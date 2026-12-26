/**
 * The fictional VELORA catalogue. This file is the single source for page content
 * and for supabase/seed.sql (regenerate with `npm run db:seed:generate`).
 */
export type LocationId = 'north-quarter' | 'garden-quarter';
export type ServiceId =
  | 'general-practice'
  | 'dental-care'
  | 'dermatology'
  | 'physiotherapy'
  | 'womens-health'
  | 'preventive-health';

export const CLINIC_TIME_ZONE = 'Europe/Amsterdam';
export const SLOT_MINUTES = 30;

export interface Service {
  id: ServiceId;
  title: string;
  summary: string;
  overview: string;
  image: string;
  imageAlt: string;
}

export interface Location {
  id: LocationId;
  name: string;
  headline: string;
  intro: string;
  summary: string;
  image: string;
  imageAlt: string;
}

/** ISO weekday: 1 = Monday … 7 = Sunday. Times are clinic-local. */
export interface ShiftTemplate {
  weekdays: number[];
  blocks: [start: string, end: string][];
}

export interface Practitioner {
  id: string;
  name: string;
  services: ServiceId[];
  location: LocationId;
  profile: string;
  image: string;
  imageAlt: string;
  schedule: ShiftTemplate;
}

export const locations: Location[] = [
  {
    id: 'north-quarter',
    name: 'North Quarter',
    headline: 'A considered clinic experience in North Quarter.',
    intro:
      'Discover the fictional North Quarter clinic, where simple wayfinding and a calm setting complement the appointment experience.',
    summary: 'Buff brick, a level entrance and a curved limestone reception.',
    image: 'A11',
    imageAlt: 'Two-storey buff brick clinic building with a pale stone entrance and glazed doors',
  },
  {
    id: 'garden-quarter',
    name: 'Garden Quarter',
    headline: 'A quieter setting in Garden Quarter.',
    intro:
      'Explore a fictional, garden-facing outpatient clinic designed around a clear, comfortable visit experience.',
    summary: 'Stone and oak, garden views and a ramped approach beside the steps.',
    image: 'A12',
    imageAlt: 'Low stone and timber clinic building set among birch trees, with a ramp and steps to the door',
  },
];

export const services: Service[] = [
  {
    id: 'general-practice',
    title: 'General Practice',
    summary: 'A straightforward way to explore primary-care appointments.',
    overview:
      'Browse the fictional general practice team and select an example consultation at a participating location. The booking experience is designed to make service selection, timing and administrative preparation easy to understand.',
    image: 'A05',
    imageAlt: 'General practice room with an oak desk, two green chairs and an examination couch',
  },
  {
    id: 'dental-care',
    title: 'Dental Care',
    summary: 'Explore dental consultation appointments in a specialist setting.',
    overview:
      'Discover the fictional dental department and its practitioners, available location and consultation times. This concept highlights a clear clinic booking journey without collecting dental records or offering clinical guidance.',
    image: 'A06',
    imageAlt: 'Dental treatment room with a grey-green chair, overhead lamp and garden window',
  },
  {
    id: 'dermatology',
    title: 'Dermatology',
    summary: 'Find the fictional skin-health consultation team.',
    overview:
      'Explore administrative appointment options with the dermatology team and choose available times. Learn about the fictional location and appointment format; clinical questions are outside this portfolio demo.',
    image: 'A07',
    imageAlt: 'Dermatology room with a white examination couch, magnifying lamp and oak cabinets',
  },
  {
    id: 'physiotherapy',
    title: 'Physiotherapy',
    summary: 'Explore appointments for movement and rehabilitation services.',
    overview:
      'View the fictional physiotherapy team, appointment availability and location information. The experience demonstrates a clear booking and scheduling process for a movement-focused service.',
    image: 'A08',
    imageAlt: 'Physiotherapy room with a padded treatment bench, wall bars and an exercise ball',
  },
  {
    id: 'womens-health',
    title: "Women's Health",
    summary: 'A discreet, respectful approach to appointment access.',
    overview:
      "Browse the fictional women's health team and schedule a demo consultation. The application provides administrative information only and does not request symptoms, history or actual personal information.",
    image: 'A09',
    imageAlt: 'Private consultation room with two armchairs, a curtain and frosted windows',
  },
  {
    id: 'preventive-health',
    title: 'Preventive Health',
    summary: 'Plan a fictional preventive-health consultation.',
    overview:
      'Find an example consultation and choose a suitable location and time. This experience demonstrates administrative planning and scheduling without giving screening or treatment advice.',
    image: 'A10',
    imageAlt: 'Consultation room with a fluted oak desk, two chairs and a garden window',
  },
];

export const practitioners: Practitioner[] = [
  {
    id: 'elise-van-dalen',
    name: 'Dr. Elise van Dalen',
    services: ['general-practice'],
    location: 'north-quarter',
    profile:
      'Featured fictional general practice practitioner. Explore the department and available sample consultation times at North Quarter.',
    image: 'A15',
    imageAlt: 'Portrait of the fictional practitioner Dr. Elise van Dalen in an ivory coat',
    schedule: {
      weekdays: [1, 2, 4],
      blocks: [
        ['09:00', '12:00'],
        ['13:00', '16:00'],
      ],
    },
  },
  {
    id: 'marcus-reed',
    name: 'Dr. Marcus Reed',
    services: ['dental-care'],
    location: 'garden-quarter',
    profile:
      'Featured fictional dental practitioner. View administrative appointment options at the Garden Quarter department.',
    image: 'A16',
    imageAlt: 'Portrait of the fictional practitioner Dr. Marcus Reed in pale blue scrubs and a coat',
    schedule: {
      weekdays: [1, 3, 4, 5],
      blocks: [
        ['09:00', '12:00'],
        ['13:30', '16:30'],
      ],
    },
  },
  {
    id: 'amara-nordin',
    name: 'Dr. Amara Nordin',
    services: ['dermatology'],
    location: 'north-quarter',
    profile: 'Fictional dermatology practitioner profile with demonstration consultation availability.',
    image: 'A17',
    imageAlt: 'Portrait of the fictional practitioner Dr. Amara Nordin in an ivory coat',
    schedule: {
      weekdays: [2, 3, 5],
      blocks: [
        ['09:30', '12:30'],
        ['13:30', '17:00'],
      ],
    },
  },
  {
    id: 'milo-fernandes',
    name: 'Milo Fernandes',
    services: ['physiotherapy'],
    location: 'garden-quarter',
    profile: 'Fictional physiotherapy practitioner profile. Browse the sample movement-service schedule.',
    image: 'A18',
    imageAlt: 'Portrait of the fictional practitioner Milo Fernandes in a teal polo shirt',
    schedule: {
      weekdays: [1, 2, 4],
      blocks: [
        ['10:00', '13:00'],
        ['14:00', '17:30'],
      ],
    },
  },
  {
    id: 'sofia-laurent',
    name: 'Dr. Sofia Laurent',
    services: ['womens-health'],
    location: 'north-quarter',
    profile:
      "Fictional women's health practitioner profile. Explore administrative appointment options at North Quarter.",
    image: 'A19',
    imageAlt: 'Portrait of the fictional practitioner Dr. Sofia Laurent in an ivory coat',
    schedule: {
      weekdays: [1, 3, 4],
      blocks: [
        ['09:00', '12:30'],
        ['13:30', '16:00'],
      ],
    },
  },
  {
    id: 'hana-ishikawa',
    name: 'Dr. Hana Ishikawa',
    services: ['preventive-health'],
    location: 'garden-quarter',
    profile: 'Fictional preventive-health practitioner profile with example consultation slots.',
    image: 'A20',
    imageAlt: 'Portrait of the fictional practitioner Dr. Hana Ishikawa in an ivory coat',
    schedule: {
      weekdays: [2, 3, 5],
      blocks: [
        ['09:00', '12:00'],
        ['13:00', '16:00'],
      ],
    },
  },
  {
    id: 'noah-bennett',
    name: 'Dr. Noah Bennett',
    services: ['general-practice', 'preventive-health'],
    location: 'north-quarter',
    profile:
      'Fictional practitioner profile available for eligible sample departments as configured in the demo schedule.',
    image: 'A21',
    imageAlt: 'Portrait of the fictional practitioner Dr. Noah Bennett in an ivory coat',
    schedule: {
      weekdays: [3, 5],
      blocks: [
        ['09:00', '12:00'],
        ['13:00', '17:00'],
      ],
    },
  },
  {
    id: 'leila-rahman',
    name: 'Dr. Leila Rahman',
    services: ['general-practice', 'womens-health'],
    location: 'north-quarter',
    profile:
      'Fictional practitioner profile with sample appointment availability across the configured departments.',
    image: 'A22',
    imageAlt: 'Portrait of the fictional practitioner Dr. Leila Rahman in an ivory coat',
    schedule: {
      weekdays: [2, 4, 5],
      blocks: [
        ['10:00', '13:00'],
        ['14:00', '17:00'],
      ],
    },
  },
];

export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const must = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`Unknown ${what}`);
  return value;
};

export const serviceById = (id: string) =>
  must(
    services.find((s) => s.id === id),
    `service ${id}`,
  );
export const locationById = (id: string) =>
  must(
    locations.find((l) => l.id === id),
    `location ${id}`,
  );
export const practitionerById = (id: string) =>
  must(
    practitioners.find((p) => p.id === id),
    `practitioner ${id}`,
  );

export const practitionersForService = (id: ServiceId) =>
  practitioners.filter((p) => p.services.includes(id));
export const practitionersAtLocation = (id: LocationId) => practitioners.filter((p) => p.location === id);
export const locationsForService = (id: ServiceId) =>
  locations.filter((l) => practitioners.some((p) => p.location === l.id && p.services.includes(id)));
export const servicesAtLocation = (id: LocationId) =>
  services.filter((s) => practitioners.some((p) => p.location === id && p.services.includes(s.id)));

/** Opening hours per weekday, derived from the published shifts at a location. */
export function locationHours(id: LocationId) {
  return WEEKDAYS.map((day, index) => {
    const blocks = practitionersAtLocation(id)
      .filter((p) => p.schedule.weekdays.includes(index + 1))
      .flatMap((p) => p.schedule.blocks);
    if (blocks.length === 0) return { day, hours: null };
    const open = blocks.map(([start]) => start).sort()[0];
    const close = blocks
      .map(([, end]) => end)
      .sort()
      .at(-1);
    return { day, hours: `${open} – ${close}` };
  });
}
