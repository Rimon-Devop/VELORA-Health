export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  topic: 'Booking' | 'Demo' | 'Privacy';
}

export const faq: FaqItem[] = [
  {
    id: 'real-appointment',
    topic: 'Demo',
    question: 'Can I make a real medical appointment?',
    answer:
      'No. VELORA Health is an independent portfolio concept. Locations, practitioner profiles and appointments are fictional.',
  },
  {
    id: 'change-appointment',
    topic: 'Booking',
    question: 'How do I change a demo appointment?',
    answer:
      'Open the appointment management view in your demo session, then choose reschedule or cancel. Changes affect only your fictional workspace.',
  },
  {
    id: 'personal-information',
    topic: 'Privacy',
    question: 'Do I need personal information?',
    answer: 'No. Choose a synthetic profile; never enter real contact details or health information.',
  },
  {
    id: 'which-location',
    topic: 'Booking',
    question: 'Which location should I select?',
    answer: 'Explore either fictional clinic based on displayed departments and available times.',
  },
  {
    id: 'email',
    topic: 'Demo',
    question: 'Will I receive an email?',
    answer:
      'No real messages are sent. Confirmation and reminder previews are available in the isolated demo workflow.',
  },
  {
    id: 'time-unavailable',
    topic: 'Booking',
    question: 'Why is a time unavailable?',
    answer: 'It may already be reserved in your demo workspace. Refresh availability or select another time.',
  },
  {
    id: 'session-length',
    topic: 'Privacy',
    question: 'How long is my demo kept?',
    answer:
      'Each demo workspace expires 24 hours after it starts and is then deleted. You can also reset it yourself at any time.',
  },
  {
    id: 'treatment-advice',
    topic: 'Demo',
    question: 'Can I request treatment advice?',
    answer:
      'No. The project demonstrates clinic administration and is not a medical service. Seek appropriate real-world professional care for medical concerns.',
  },
];
