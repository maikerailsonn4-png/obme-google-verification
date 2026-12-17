import { randomUUID } from "node:crypto";
import { chmod, readFile, writeFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { obmeActivity, obmePortalProfiles, obmeUsers } from "../drizzle/schema";
import { getDb } from "../server/db";
import { createPortalCredentialPdf } from "../server/_core/obmePortalApi";
import { createTemporaryPortalPassword, decryptPortalPayload, encryptPortalPayload, hashPortalPassword, portalNameFingerprint, type PortalAward } from "../shared/obmePortal";

const sourcePath = "/tmp/obme-2026-awards.json";
const outputPath = "/home/ubuntu/obme-2026-credenciais-confidenciais.pdf";
const expected = { "1": 11, "2": 40, "3": 36 } as const;

async function main() {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const source = JSON.parse(await readFile(sourcePath, "utf8")) as Array<Omit<PortalAward, "fullName"> & { name: string }>;
  const awards: PortalAward[] = source.map(({ name, ...award }) => ({ ...award, fullName: name }));
  if (awards.length !== 87 || Object.entries(expected).some(([level, count]) => awards.filter((award) => award.level === level).length !== count)) throw new Error("A fonte do PDF não corresponde às contagens conferidas.");
  const bad = awards.some((award) => award.year !== 2026 || !["1", "2", "3"].includes(award.level) || !Number.isInteger(award.rank) || award.rank < 1 || !award.fullName.trim() || award.fullName.length > 180 || !Number.isInteger(award.score) || award.score < 0 || award.score > 20 || !["Ouro", "Prata", "Bronze", "Menção honrosa", "Participação"].includes(award.medal));
  if (bad) throw new Error("A fonte contém um registro fora do formato esperado.");

  const allProfiles = await db.select().from(obmePortalProfiles);
  const existing = allProfiles.filter((profile) => decryptPortalPayload(profile).year === 2026);
  if (existing.length !== 0 && existing.length !== awards.length) throw new Error("Importação parcial existente; nenhuma alteração foi feita.");
  const existingUsers = await db.select({ id: obmeUsers.id }).from(obmeUsers).where(eq(obmeUsers.role, "participant"));
  let credentialRows: Array<{ fullName: string; level: string; username: string; temporaryPassword: string | null }>;

  if (existing.length === awards.length) {
    const map = new Map(existingUsers.map((account) => [account.id, account]));
    credentialRows = existing.flatMap((profile) => {
      const account = map.get(profile.userId);
      if (!account) return [];
      const payload = decryptPortalPayload(profile);
      return [{ fullName: payload.fullName, level: payload.level, username: payload.fullName, temporaryPassword: payload.temporaryPassword }];
    });
    if (credentialRows.length !== awards.length) throw new Error("Perfis existentes incompletos; não recriei senhas.");
  } else {
    const accounts: Array<typeof obmeUsers.$inferInsert> = [];
    const profiles: Array<typeof obmePortalProfiles.$inferInsert> = [];
    const created: Array<{ fullName: string; level: string; username: string; temporaryPassword: string | null }> = [];
    for (let offset = 0; offset < awards.length; offset += 4) {
      const batch = awards.slice(offset, offset + 4);
      const prepared = await Promise.all(batch.map(async (award) => {
        const id = randomUUID();
        const temporaryPassword = createTemporaryPortalPassword();
        const fingerprint = portalNameFingerprint(award.fullName);
        const username = `portal-${fingerprint.slice(0, 24)}-${award.level}-${award.rank}`;
        const encrypted = encryptPortalPayload({ ...award, temporaryPassword });
        const permissions = JSON.stringify({ portalAccess: true, viewResults: true, viewLessons: false });
        return {
          account: { id, fullName: "Participante OBME 2026", username, email: null, passwordHash: await hashPortalPassword(temporaryPassword), role: "participant" as const, status: "active" as const, mustChangePassword: true, permissions },
          profile: { id: randomUUID(), userId: id, nameFingerprint: fingerprint, ...encrypted },
          credential: { fullName: award.fullName, level: award.level, username: award.fullName, temporaryPassword },
        };
      }));
      for (const row of prepared) { accounts.push(row.account); profiles.push(row.profile); created.push(row.credential); }
    }
    const participantCount = existingUsers.length;
    if (participantCount) throw new Error("Há contas participantes sem perfil; importação interrompida para evitar colisões.");
    await db.transaction(async (tx) => {
      await tx.insert(obmeUsers).values(accounts);
      await tx.insert(obmePortalProfiles).values(profiles);
      await tx.insert(obmeActivity).values({ id: randomUUID(), actorId: null, action: "portal.accounts.imported", entityType: "portal_account", details: JSON.stringify({ year: 2026, count: accounts.length, levels: expected }) });
    });
    credentialRows = created;
  }

  if (credentialRows.length !== awards.length) throw new Error("Não foi possível construir o arquivo completo de credenciais.");
  const pdf = await createPortalCredentialPdf(credentialRows);
  await writeFile(outputPath, pdf, { mode: 0o600 });
  await chmod(outputPath, 0o600);
  console.log(JSON.stringify({ year: 2026, accounts: credentialRows.length, levels: expected, created: existing.length === 0, pdf: outputPath, fileMode: "0600" }));
}

main().then(() => process.exit(0)).catch((error: unknown) => { console.error(error instanceof Error ? error.message : "Provisionamento falhou."); process.exit(1); });
