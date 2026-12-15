type AnniversaryPerson = {
  id: number;
  firstName: string;
  lastName: string;
  startDate: string;
  photoFileId: string | null;
};

// The anniversary in `year`; 29 February rolls over to 1 March in common years.
function anniversaryDate(startDate: string, year: number) {
  const [, month, day] = startDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12))
    .toISOString()
    .slice(0, 10);
}

// Every work anniversary in today's calendar month, past days included.
export function monthAnniversaries<T extends AnniversaryPerson>(
  people: T[],
  today: string,
) {
  const year = Number(today.slice(0, 4));
  return people
    .map((person) => ({
      ...person,
      years: year - Number(person.startDate.slice(0, 4)),
      date: anniversaryDate(person.startDate, year),
    }))
    .filter(
      (person) =>
        person.years > 0 && person.date.slice(0, 7) === today.slice(0, 7),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The `count` anniversaries closest to today, in date order: upcoming ones
 * first, then the most recent past ones when the month has fewer left.
 */
export function nearestAnniversaries<T extends { date: string }>(
  month: T[],
  today: string,
  count: number,
) {
  const upcoming = month.filter((person) => person.date >= today);
  const past = month.filter((person) => person.date < today);
  const fill = Math.max(count - upcoming.length, 0);
  return [...(fill ? past.slice(-fill) : []), ...upcoming].slice(0, count);
}

// The v1 client API keeps its original contract: the next 45 days, at most 5.
export function upcomingAnniversaries(
  people: AnniversaryPerson[],
  today: string,
) {
  const todayDate = new Date(`${today}T12:00:00Z`);
  const year = todayDate.getUTCFullYear();
  return people
    .filter(
      (person) =>
        new Date(`${person.startDate}T12:00:00Z`).getTime() <=
        todayDate.getTime(),
    )
    .map(({ id, firstName, lastName, startDate }) => {
      const started = new Date(`${startDate}T12:00:00Z`);
      let next = new Date(
        Date.UTC(year, started.getUTCMonth(), started.getUTCDate(), 12),
      );
      if (next < todayDate) {
        next = new Date(
          Date.UTC(year + 1, started.getUTCMonth(), started.getUTCDate(), 12),
        );
      }
      const daysUntil = Math.round(
        (next.getTime() - todayDate.getTime()) / 86_400_000,
      );
      return {
        id,
        firstName,
        lastName,
        startDate,
        years: next.getUTCFullYear() - started.getUTCFullYear(),
        nextDate: next.toISOString().slice(0, 10),
        daysUntil,
      };
    })
    .filter((person) => person.years > 0 && person.daysUntil <= 45)
    .sort((a, b) => a.daysUntil - b.daysUntil)
    .slice(0, 5);
}
