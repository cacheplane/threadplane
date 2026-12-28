export const runs = [
  {
    prompt:
      'Plan a trip from LAX to JFK on June 15. I need to be in Manhattan for dinner.',
    tasks: [
      [
        'Research',
        'Compare airport transfers',
        'From JFK, take the AirTrain to Jamaica and the LIRR to Penn Station. Allow 35–45 minutes.',
      ],
      [
        'Booking',
        'Compare three nonstop flights',
        'Delta leaves in the morning, JetBlue at midday and American overnight. The morning flight leaves time for dinner in Manhattan.',
      ],
      [
        'Itinerary',
        'Build the day around arrival',
        'Arrive at LAX by 7:30 AM. Take the 9 AM nonstop and transfer to Manhattan after landing at 5:30 PM.',
      ],
    ],
    steps: [
      [
        'Research',
        'Start with the airports',
        'I’ll check the transfers first so the flight comparison includes time on the ground.',
        [1, 0, 0],
      ],
      [
        'Flights',
        'Compare nonstop flights',
        'The train from JFK takes about 35–45 minutes. I’ll compare arrival times for three flights.',
        [2, 1, 0],
      ],
      [
        'Itinerary',
        'Work back from dinner',
        'The morning nonstop leaves the most time in Manhattan. I’ll add the airport transfers.',
        [2, 2, 1],
      ],
      [
        'Plan',
        'June 15 · Los Angeles to New York',
        'Take the morning nonstop and the train into Manhattan.',
        [2, 2, 2],
        [
          '7:30 AM PT|Arrive at LAX',
          '9:00 AM PT|Depart for New York',
          '5:30 PM ET|Land at JFK',
          'From JFK|AirTrain → Jamaica → Penn Station',
        ],
      ],
    ],
  },
  {
    prompt: 'Compare field data and weather at Aspen and Denver.',
    tasks: [
      [
        'Field researcher',
        'Aspen · Field data',
        'KASE · Elevation 7,820 ft. Longest runway 8,006 ft.',
      ],
      [
        'Field researcher',
        'Denver · Field data',
        'KDEN · Elevation 5,434 ft. Longest runway 16,000 ft.',
      ],
      [
        'Weather analyst',
        'Aspen · Weather',
        'KASE · Wind from 300° at 6 kt. Visibility 10 miles. Mountain wave advisory.',
      ],
      [
        'Weather analyst',
        'Denver · Weather',
        'KDEN · North wind at 22 kt, gusting to 31 kt. Visibility 10 miles.',
      ],
    ],
    steps: [
      [
        'Delegate',
        'Four tasks in parallel',
        'Two field researchers will check elevation and runway length while two weather analysts review wind and visibility.',
        [1, 1, 1, 1],
      ],
      [
        'Field data',
        'Field reports received',
        'Aspen sits 2,386 feet higher than Denver. Denver’s longest runway is nearly twice as long.',
        [2, 2, 1, 1],
      ],
      [
        'Weather',
        'Waiting on Denver',
        'Aspen reported 6 kt winds and a mountain wave advisory. The Denver weather lookup is still running.',
        [2, 2, 2, 1],
      ],
      [
        'Compare',
        'Aspen and Denver',
        'Denver has the longer runway and stronger winds. Both reports show ten miles of visibility.',
        [2, 2, 2, 2],
        [
          'Airport|Aspen · Denver',
          'Elevation|7,820 ft · 5,434 ft',
          'Runway|8,006 ft · 16,000 ft',
          'Wind|6 kt · 22 kt, gusting to 31 kt',
          'Visibility|10 mi · 10 mi',
        ],
      ],
    ],
  },
] as const;
