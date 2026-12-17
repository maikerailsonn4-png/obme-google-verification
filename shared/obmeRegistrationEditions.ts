export const FIRST_REGISTRATION_EDITION = "obme-edicao-1" as const;
export const SECOND_REGISTRATION_EDITION = "obme-edicao-2" as const;

export type RegistrationEdition = typeof FIRST_REGISTRATION_EDITION | typeof SECOND_REGISTRATION_EDITION;

/** Older rows remain NULL in storage and are displayed in the first-edition archive only. */
export function effectiveRegistrationEdition(editionSlug: string | null | undefined): RegistrationEdition {
  return editionSlug === SECOND_REGISTRATION_EDITION ? SECOND_REGISTRATION_EDITION : FIRST_REGISTRATION_EDITION;
}

export function registrationMatchesEdition(editionSlug: string | null | undefined, selected: RegistrationEdition): boolean {
  return effectiveRegistrationEdition(editionSlug) === selected;
}
