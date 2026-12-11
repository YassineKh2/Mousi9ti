/** Built-in weekly routine templates. Stored schedules start from one of these. */
export interface RoutineTemplateDay {
  day: string;
  name: string;
  focusTheme: string;
  goalDurationMins: number;
  defaultBpm: number;
  modules: {
    id: string;
    title: string;
    durationMin: number;
    completed: boolean;
  }[];
  tasks: { id: string; text: string; completed: boolean }[];
}

export const DEFAULT_WEEKLY_SCHEDULE: RoutineTemplateDay[] = [
  {
    day: "MON",
    name: "Monday",
    focusTheme: "Scale Mastery & Pentatonic Flows",
    goalDurationMins: 30,
    defaultBpm: 100,
    modules: [
      {
        id: "m1",
        title: "Warm-up Chromatics",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m2",
        title: "Major Scale Box Positions",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "Improvisation Backing Track",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Warm up with a C major scale pattern @scale(C major) @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Practice the C major scale across two nearby neck positions @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Improvise over a simple backing track at a steady tempo @bpm(100) @time(10)",
        completed: false,
      },
    ],
  },
  {
    day: "TUE",
    name: "Tuesday",
    focusTheme: "Chord Voicings & Transitions",
    goalDurationMins: 30,
    defaultBpm: 110,
    modules: [
      {
        id: "m1",
        title: "Chord Inversion Arpeggios",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m2",
        title: "Smooth Chord Changes",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "Metronome Timing Drill",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Practice smooth G major to C major chord changes @chord(G major) @chord(C major) @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Practice G major chord voicings and clean transitions @key(G Major) @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Strum a steady rhythm with a metronome @bpm(110) @time(10)",
        completed: false,
      },
    ],
  },
  {
    day: "WED",
    name: "Wednesday",
    focusTheme: "Speed, Agility & Finger Independence",
    goalDurationMins: 30,
    defaultBpm: 100,
    modules: [
      {
        id: "m1",
        title: "Spider Drill Warm-up",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m2",
        title: "Alternate Picking Speed Burst",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "String Skipping Etude",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Play a relaxed 1-2-3-4 finger warm-up with even timing @bpm(100) @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Practice controlled alternate picking at a comfortable speed @technique(Alternate Picking) @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Practice a short string-skipping pattern slowly for clean accuracy @time(10)",
        completed: false,
      },
    ],
  },
  {
    day: "THU",
    name: "Thursday",
    focusTheme: "Fretboard Visualization & CAGED Transitions",
    goalDurationMins: 30,
    defaultBpm: 100,
    modules: [
      {
        id: "m1",
        title: "Warm-up Chromatics",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m2",
        title: "Random Note Fretboard Drill",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "CAGED Scale Position Linking",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Warm up with a short chromatic pattern across the strings @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Practice G major to C major chord changes with clean transitions @key(G Major) @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Practice the A minor pentatonic scale between two nearby positions @scale(A pentatonic minor) @time(10)",
        completed: false,
      },
    ],
  },
  {
    day: "FRI",
    name: "Friday",
    focusTheme: "Rhythm, Strumming & Grooves",
    goalDurationMins: 30,
    defaultBpm: 80,
    modules: [
      {
        id: "m1",
        title: "Syncopated Rhythm Patterns",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m2",
        title: "Metronome Subdivision Drill",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "Steady Strumming Practice",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Practice a relaxed down-up strumming pattern @bpm(80) @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Work on a simple syncopated rhythm while keeping a steady pulse @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Practice eighth-note subdivisions with a metronome @metronome(80,4/4) @time(10)",
        completed: false,
      },
    ],
  },
  {
    day: "SAT",
    name: "Saturday",
    focusTheme: "Repertoire & Full Practice Suite",
    goalDurationMins: 30,
    defaultBpm: 90,
    modules: [
      {
        id: "m1",
        title: "Full Song Playthroughs",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m2",
        title: "Sweep Picking & Arpeggios",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "Improvisation Jam Session",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Practice a short section of a current song and focus on clean changes @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Practice chord-to-chord transitions from your current repertoire @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Play a short song section through at a comfortable tempo @bpm(90) @time(10)",
        completed: false,
      },
    ],
  },
  {
    day: "SUN",
    name: "Sunday",
    focusTheme: "Review, Tone & Free Improvisation",
    goalDurationMins: 30,
    defaultBpm: 80,
    modules: [
      {
        id: "m1",
        title: "Free Flow Improvisation",
        durationMin: 15,
        completed: false,
      },
      {
        id: "m2",
        title: "Weekly Review & Reflection",
        durationMin: 10,
        completed: false,
      },
      {
        id: "m3",
        title: "Relaxed Playing & Next-Week Goal",
        durationMin: 10,
        completed: false,
      },
    ],
    tasks: [
      {
        id: "t1",
        text: "Improvise freely using the A minor scale @key(A Minor) @time(10)",
        completed: false,
      },
      {
        id: "t2",
        text: "Review one riff or song section from this week @time(10)",
        completed: false,
      },
      {
        id: "t3",
        text: "Finish with relaxed playing and note one goal for next week @time(10)",
        completed: false,
      },
    ],
  },
];

const PIANO_WEEKLY_PLAN: Record<
  string,
  {
    focusTheme: string;
    goalDurationMins: number;
    defaultBpm: number;
    modules: { title: string; durationMin: number }[];
    tasks: string[];
  }
> = {
  MON: {
    focusTheme: "Relaxed Technique, Scales & Repertoire",
    goalDurationMins: 30,
    defaultBpm: 70,
    modules: [
      { title: "Relaxed Five-Finger Warm-up", durationMin: 5 },
      { title: "C Major Scale", durationMin: 10 },
      { title: "Focused Piece Practice", durationMin: 15 },
    ],
    tasks: [
      "Warm up with a relaxed five-finger pattern, hands separately, aiming for even tone @time(5)",
      "Practice the C major scale one octave, hands separately then together if comfortable @scale(C major) @time(10)",
      "Practice a short passage from your current piece slowly; focus on accurate notes and steady rhythm @time(15)",
    ],
  },
  TUE: {
    focusTheme: "Reading, Rhythm & Chord Foundations",
    goalDurationMins: 30,
    defaultBpm: 70,
    modules: [
      { title: "Short Sight-Reading Passage", durationMin: 10 },
      { title: "G Major & Tonic Chord", durationMin: 10 },
      { title: "Piece Passage Practice", durationMin: 10 },
    ],
    tasks: [
      "Sight-read a short, easy passage slowly without stopping to correct each note @time(10)",
      "Practice the G major scale and G major triad, hands separately first @scale(G major) @chord(G major) @time(10)",
      "Work on one small section of your current piece with a steady pulse @time(10)",
    ],
  },
  WED: {
    focusTheme: "Hand Coordination & Even Playing",
    goalDurationMins: 30,
    defaultBpm: 65,
    modules: [
      { title: "Hands-Together Coordination", durationMin: 10 },
      { title: "Broken Chord Pattern", durationMin: 10 },
      { title: "Piece Practice", durationMin: 10 },
    ],
    tasks: [
      "Practice a simple hands-together pattern slowly; keep both parts even and relaxed @technique(Hand Independence & Coordination) @time(10)",
      "Play a C major broken-chord pattern, listening for an even sound @chord(C major) @time(10)",
      "Repeat a short piece passage hands separately where needed, then put it together @time(10)",
    ],
  },
  THU: {
    focusTheme: "Minor-Key Scale, Chords & Reading",
    goalDurationMins: 30,
    defaultBpm: 65,
    modules: [
      { title: "A Minor Scale", durationMin: 10 },
      { title: "A Minor Chord Pattern", durationMin: 10 },
      { title: "Sight-Reading", durationMin: 10 },
    ],
    tasks: [
      "Practice the A natural minor scale slowly, hands separately, with accurate fingering @scale(A minor) @time(10)",
      "Play an A minor triad in root position and inversion, listening for an even tone @chord(A minor) @time(10)",
      "Sight-read a short passage at a comfortable tempo and keep going through small mistakes @time(10)",
    ],
  },
  FRI: {
    focusTheme: "Musical Expression & Repertoire",
    goalDurationMins: 30,
    defaultBpm: 70,
    modules: [
      { title: "Articulation & Dynamics", durationMin: 10 },
      { title: "Difficult Passage in Small Sections", durationMin: 10 },
      { title: "Expressive Play-Through", durationMin: 10 },
    ],
    tasks: [
      "Choose one phrase from your piece and practice its dynamics and articulation deliberately @time(10)",
      "Slow down one difficult passage and repeat only the small section that needs work @time(10)",
      "Play the piece or section through while listening for phrasing and an even pulse @time(10)",
    ],
  },
  SAT: {
    focusTheme: "Repertoire Building & Confident Play-Through",
    goalDurationMins: 35,
    defaultBpm: 70,
    modules: [
      { title: "Learn a New Short Passage", durationMin: 15 },
      { title: "Connect Practiced Sections", durationMin: 10 },
      { title: "Play-Through & Listen", durationMin: 10 },
    ],
    tasks: [
      "Learn a short new passage by checking notes and rhythm before gradually increasing tempo @time(15)",
      "Join two practiced sections together and note any transition that needs extra work @time(10)",
      "Play the piece through at a comfortable tempo and listen for an even, expressive sound @time(10)",
    ],
  },
  SUN: {
    focusTheme: "Light Review & Enjoyment",
    goalDurationMins: 30,
    defaultBpm: 60,
    modules: [
      { title: "Review a Familiar Piece", durationMin: 10 },
      { title: "Easy Reading", durationMin: 10 },
      { title: "Favorite Music", durationMin: 10 },
    ],
    tasks: [
      "Review one familiar piece slowly and notice which passage feels more secure now @time(10)",
      "Sight-read an easy passage at a comfortable pace @time(10)",
      "Finish with a favorite piece, keeping the session relaxed @time(10)",
    ],
  },
};

export const DEFAULT_PIANO_WEEKLY_SCHEDULE: RoutineTemplateDay[] =
  DEFAULT_WEEKLY_SCHEDULE.map((day) => {
    const pianoPlan = PIANO_WEEKLY_PLAN[day.day];
    return {
      ...day,
      focusTheme: pianoPlan.focusTheme,
      goalDurationMins: pianoPlan.goalDurationMins,
      defaultBpm: pianoPlan.defaultBpm,
      modules: pianoPlan.modules.map((module, index) => ({
        ...module,
        id: `piano-${day.day.toLowerCase()}-module-${index + 1}`,
        completed: false,
      })),
      tasks: pianoPlan.tasks.map((text, index) => ({
        id: `piano-${day.day.toLowerCase()}-task-${index + 1}`,
        text,
        completed: false,
      })),
    };
  });

const BASS_WEEKLY_PLAN: Record<
  string,
  {
    focusTheme: string;
    goalDurationMins: number;
    defaultBpm: number;
    modules: { title: string; durationMin: number }[];
    tasks: string[];
  }
> = {
  MON: {
    focusTheme: "Technique, E Minor & Steady Notes",
    goalDurationMins: 30,
    defaultBpm: 80,
    modules: [
      { title: "Chromatic Finger Warm-up", durationMin: 5 },
      { title: "E Minor Pentatonic Scale", durationMin: 10 },
      { title: "Root-and-Fifth Groove", durationMin: 15 },
    ],
    tasks: [
      "Warm up with a relaxed chromatic pattern, one finger per fret @time(5)",
      "Practice the E minor pentatonic scale across the neck @scale(E minor pentatonic) @time(10)",
      "Play a steady root-and-fifth groove with a metronome, keeping notes even @bpm(80) @time(15)",
    ],
  },
  TUE: {
    focusTheme: "Fretboard Notes & Clean Transitions",
    goalDurationMins: 30,
    defaultBpm: 75,
    modules: [
      { title: "Open-String Note Names", durationMin: 10 },
      { title: "A Minor Scale", durationMin: 10 },
      { title: "Two-Chord Bass Line", durationMin: 10 },
    ],
    tasks: [
      "Name the notes on the E and A strings up to the fifth fret, then check them on your fretboard @time(10)",
      "Practice the A natural minor scale slowly with alternating fingers @scale(A minor) @time(10)",
      "Build a simple bass line between A minor and D minor using clear root notes @chord(A minor) @chord(D minor) @time(10)",
    ],
  },
  WED: {
    focusTheme: "Right-Hand Control & Muting",
    goalDurationMins: 30,
    defaultBpm: 70,
    modules: [
      { title: "Alternating-Finger Plucking", durationMin: 10 },
      { title: "String-Crossing Drill", durationMin: 10 },
      { title: "Muted Eighth-Note Groove", durationMin: 10 },
    ],
    tasks: [
      "Practice alternating index and middle fingers on one string with an even volume @time(10)",
      "Play a slow string-crossing exercise and keep unused strings quiet @exercise(Spider Drill) @time(10)",
      "Play muted eighth notes with a metronome, staying relaxed and consistent @bpm(70) @time(10)",
    ],
  },
  THU: {
    focusTheme: "Major Scales & Chord Tones",
    goalDurationMins: 30,
    defaultBpm: 75,
    modules: [
      { title: "G Major Scale", durationMin: 10 },
      { title: "Root-Third-Fifth Arpeggios", durationMin: 10 },
      { title: "Chord-Tone Connection", durationMin: 10 },
    ],
    tasks: [
      "Practice the G major scale in one comfortable position, ascending and descending @scale(G major) @time(10)",
      "Play G major and C major arpeggios using root, third, and fifth @chord(G major) @chord(C major) @time(10)",
      "Create a simple line that connects chord tones when moving from G to C @time(10)",
    ],
  },
  FRI: {
    focusTheme: "Timing, Dynamics & Groove",
    goalDurationMins: 30,
    defaultBpm: 85,
    modules: [
      { title: "Quarter-Note Pulse", durationMin: 10 },
      { title: "Dynamic Control", durationMin: 10 },
      { title: "Pocket Groove Practice", durationMin: 10 },
    ],
    tasks: [
      "Play quarter notes with a metronome and make every note the same length @bpm(85) @time(10)",
      "Repeat a short bass phrase softly and loudly without changing its tempo @time(10)",
      "Practice a simple groove with a drum loop and listen for a steady pocket @time(10)",
    ],
  },
  SAT: {
    focusTheme: "Song Repertoire & Listening",
    goalDurationMins: 35,
    defaultBpm: 80,
    modules: [
      { title: "Learn a Song Section", durationMin: 15 },
      { title: "Slow Repetition", durationMin: 10 },
      { title: "Play Along & Review", durationMin: 10 },
    ],
    tasks: [
      "Learn a short bass part from a song, focusing first on the rhythm and root notes @time(15)",
      "Practice the trickiest transition slowly until the notes ring cleanly @time(10)",
      "Play along with the recording and note one part to revisit next time @time(10)",
    ],
  },
  SUN: {
    focusTheme: "Light Review & Enjoyment",
    goalDurationMins: 25,
    defaultBpm: 70,
    modules: [
      { title: "Review a Familiar Scale", durationMin: 5 },
      { title: "Revisit a Favorite Groove", durationMin: 10 },
      { title: "Free Play & Reflection", durationMin: 10 },
    ],
    tasks: [
      "Review a familiar scale slowly and check that each note sounds clean @scale(E minor pentatonic) @time(5)",
      "Play a favorite groove at a comfortable tempo, keeping a relaxed feel @time(10)",
      "Finish with free playing and choose one small focus for next week @time(10)",
    ],
  },
};

export const DEFAULT_BASS_WEEKLY_SCHEDULE: RoutineTemplateDay[] =
  DEFAULT_WEEKLY_SCHEDULE.map((day) => {
    const bassPlan = BASS_WEEKLY_PLAN[day.day];
    return {
      ...day,
      focusTheme: bassPlan.focusTheme,
      goalDurationMins: bassPlan.goalDurationMins,
      defaultBpm: bassPlan.defaultBpm,
      modules: bassPlan.modules.map((module, index) => ({
        ...module,
        id: `bass-${day.day.toLowerCase()}-module-${index + 1}`,
        completed: false,
      })),
      tasks: bassPlan.tasks.map((text, index) => ({
        id: `bass-${day.day.toLowerCase()}-task-${index + 1}`,
        text,
        completed: false,
      })),
    };
  });
