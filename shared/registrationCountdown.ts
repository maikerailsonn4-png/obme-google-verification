export type CountdownParts = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  complete: boolean;
};

export function getCountdownParts(now: number | Date, target: number | Date): CountdownParts {
  const currentTime = now instanceof Date ? now.getTime() : now;
  const targetTime = target instanceof Date ? target.getTime() : target;
  const totalSeconds = Math.max(0, Math.ceil((targetTime - currentTime) / 1000));
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
    complete: totalSeconds === 0,
  };
}
