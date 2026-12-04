export type User = {
  uid: string;
};

export type Swimmer = {
    id: string;
    firstName: string;
    lastName: string;
    name: string;
    team: string;
    gender: 'M' | 'F' | 'X';
    event: string;
    entryTime: string;
    category: string;
    status: 'registered' | 'dq' | 'dns';
    lane?: number;
    createdAt?: any;
    bestTimes?: Record<string, string>;
    isTest?: boolean;
    /** Firebase Auth uid when this engagement belongs to a linked account. */
    authUid?: string;
    profileId?: string;
};

/** `email` is the current provider; google/twitter kept for legacy claimed profiles. */
export type AuthProviderId = 'email' | 'google' | 'twitter';

export type Profile = {
    id: string;
    firstName: string;
    lastName: string;
    name: string;
    email?: string;
    phone?: string;
    licenseNumber?: string;
    birthDate?: string;
    team: string;
    gender: 'M' | 'F';
    category: string;
    updatedAt?: any;
    isTest?: boolean;
    bestTimes?: Record<string, string>;
    /**
     * Official-deleted marks: eventNorm → time string to ignore in Meilleurs temps
     * / leaderboards (covers archive-sourced PBs that would otherwise reappear).
     */
    excludedBestTimes?: Record<string, string>;
    /** Optional public photo URL for the records vitrine / profile. */
    photoUrl?: string;
    /** Firebase Auth uid when the swimmer claimed this profile. */
    authUid?: string;
    authProvider?: AuthProviderId;
    authLinkedAt?: any;
    /** True once an account is linked — validated swimmer identity. */
    authVerified?: boolean;
};

export type Performance = {
    id: string;
    swimmerId: string;
    swimmerName?: string;
    gender?: 'M' | 'F' | 'X';
    distance: string;
    stroke: string;
    time: string;
    date: string;
    location?: string;
    source: 'automatic' | 'manual';
    competitionName?: string;
    createdAt?: any;
};

export type Team = {
    id: string;
    name: string;
};

/** User-reported idea / bug for Gestion → Retours. */
export type SiteFeedback = {
  id: string;
  message: string;
  kind: 'problem' | 'idea' | 'other';
  source?: 'widget' | 'post_inscription';
  pagePath?: string | null;
  contactEmail?: string | null;
  contactName?: string | null;
  reporterUid?: string | null;
  reporterEmail?: string | null;
  status?: 'new' | 'seen' | 'done';
  createdAt?: unknown;
  createdAtIso?: string;
};

export type Event = {
    id: string;
    name: string;
};

export type EditionEvent = Event;

export type Heat = {
    id: string;
    number: number;
    event: string;
    gender: 'M' | 'F' | 'X';
    swimmers: Swimmer[];
    isCollapsed: boolean;
    eventGlobalSortOrder?: number;
    recordContext?: {
        isBroken: boolean;
        /** True when the new mark also beats the full-site historical baseline. */
        brokeHistorical?: boolean;
        newRecord: { time: string, holder: string } | null;
        oldRecord: { time: string, holder: string } | null;
        historicalRecord?: { time: string, holder: string } | null;
        /**
         * First swimmer this session who beat the historical baseline
         * (kept for the rest of the live so later heats still show « vient d'être battu par »).
         */
        historicalBrokenBy?: { time: string, holder: string } | null;
        currentBest: { time: string, holder: string } | null;
        isHistoricalBaseline: boolean;
        /** Current best for this event+gender after all heats (synced live). */
        sessionRecord?: { time: string, holder: string } | null;
        /** Ready-to-read mic script when this heat broke a record. */
        micAnnouncement?: string | null;
    }
};

export type Ranking = Swimmer & {
    finalTimeStr: string;
    finalTimeSec: number;
    points: number;
    /** True when this result is the current record for the event+gender. */
    isRecord?: boolean;
};

export type TeamScore = {
    team: string;
    score: number;
};

export type SwimmerPoint = {
    id: string;
    name: string;
    gender: 'M' | 'F' | 'X';
    team: string;
    category: string;
    totalPoints: number;
};

export type ArchivedCompetition = {
    id: string;
    name: string;
    archivedAt: any;
    eventDate?: string;
    data: {
        teams: Team[];
        events: Event[];
        swimmers: Swimmer[];
        heats: Heat[];
        results: Record<string, string>;
        rankings: Ranking[];
        teamScores: TeamScore[];
        swimmerPoints: SwimmerPoint[];
    }
}

export type AppConfig = {
    isRegistrationOpen: boolean;
    registrationOpeningDate?: string;
    eventDate?: string;
    /** Public homepage edition label: "SOIREE DES SPRINTS n°{editionNumber}" */
    editionNumber?: number;
    /** Public homepage season badge text after "SAISON ", e.g. "2025 / 2026" */
    seasonLabel?: string;
    /** HH:mm — after this time on event day, unchecked swimmers can be auto-marked absent. */
    attendanceCutoffTime?: string;
    /** When true, pending check-ins become absent after attendanceCutoffTime. */
    attendanceAutoAbsentEnabled?: boolean;
    /** HH:mm — recommended arrival shown on the public homepage. */
    arrivalRecommendedTime?: string;
    /** HH:mm — latest acceptable arrival on event day. */
    arrivalLatestTime?: string;
    /** HH:mm — public event end time (homepage schedule range). */
    eventEndTime?: string;
}

/** Reception check-in sheet — one row per person (all their events). */
export type AttendanceStatus = 'pending' | 'present' | 'absent';

export type AttendanceRecord = {
    id: string;
    personKey: string;
    firstName: string;
    lastName: string;
    name: string;
    team?: string;
    gender?: 'M' | 'F' | 'X';
    profileId?: string;
    status: AttendanceStatus;
    checkInToken: string;
    checkedInAt?: any;
    source?: 'manual' | 'qr' | 'auto';
    updatedAt?: any;
}

/** Swimmer request to change a live-edition engagement (admin must approve). */
export type EngagementChangeRequestType = 'delete' | 'change_time' | 'change_event';
export type EngagementChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export type EngagementChangeRequest = {
    id: string;
    type: EngagementChangeRequestType;
    status: EngagementChangeRequestStatus;
    swimmerId: string;
    event: string;
    requestedEvent?: string;
    currentEntryTime?: string;
    requestedEntryTime?: string;
    reason?: string;
    profileId: string;
    swimmerName: string;
    authUid: string;
    email?: string;
    createdAt?: any;
    resolvedAt?: any;
    resolvedBy?: string;
    adminNote?: string;
};

export type AppNotification = {
    id: string;
    authUid: string;
    title: string;
    body: string;
    kind: 'change_request';
    relatedRequestId?: string;
    read: boolean;
    createdAt?: any;
};

/** Outbox for transactional emails (picked up by a mailer extension / Cloud Function). */
export type MailQueueItem = {
    id: string;
    to: string;
    subject: string;
    body: string;
    relatedRequestId?: string;
    createdAt?: any;
    sent?: boolean;
};
