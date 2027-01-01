export const MODULE_ID = "ffg-azecraft-addon";
export const FLAG_KEY = "dashboard";
export const SCHEMA_VERSION = 1;

export const DEFAULT_SLOT_COUNT = 6;
export const MAX_SLOT_COUNT = 12;

export const MISSION_PANELS = [
    { key: "objective", label: "Current mission", pageName: "Objective", folderName: "Objectives" },
    { key: "intel", label: "Key intel", pageName: "Intel", folderName: "Key Intel" }
];

export const LEDGER_ROOT_FOLDER_NAME = "Mission Dashboard";
export const DESIRE_MAX_LENGTH = 500;
export const PEOPLE_TEXT_MAX_LENGTH = 120;
export const PEOPLE_NOTE_MAX_LENGTH = 500;
export const REASON_MAX_LENGTH = 300;

export const PARTY_FOLDER_NAME = "Player Characters";

export const TEMPLATE_ROOT = `modules/${MODULE_ID}/templates/mission-dashboard`;
export const PLACEHOLDER_ART = `modules/${MODULE_ID}/assets/mission-dashboard/placeholder.svg`;

export const SETTINGS = {
    hidden: "dashboardHidden",
    compact: "dashboardCompact",
    railLevel: "dashboardRailLevel",
    ledgerLevel: "dashboardLedgerLevel",
    ledgerFont: "dashboardLedgerFont",
    missionCollapsed: "dashboardMissionCollapsed",
    style: "dashboardStyle",
    columns: "dashboardColumns",
    ledger: "campaignLedgerUuid",
    resourcesLedger: "resourcesLedgerUuid",
    squads: "squads",
    activeSquad: "activeSquadId",
    ledgerChoices: "dashboardLedgerChoices",
    campaignDashboard: "campaignDashboard",
    showOnAllScenes: "showOnAllScenes"
};

export const OWNERSHIP = {
    NONE: 0,
    LIMITED: 1,
    OBSERVER: 2,
    OWNER: 3
};
