// The slice of Home Assistant's frontend `hass` object this panel uses.
// panel_custom hands the element a live `hass` on every state change.

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
  last_changed: string;
  last_updated: string;
}

export interface HassUser {
  id: string;
  name: string;
  is_admin: boolean;
}

// Registry entries the frontend keeps on `hass` (HA 2024.4+). Optional, so
// the panel still works (without rooms) on older versions.
export interface EntityReg { entity_id: string; name?: string | null; device_id?: string | null; area_id?: string | null; hidden?: boolean; entity_category?: string | null; platform?: string; translation_key?: string | null }
export interface DeviceReg { id: string; name?: string | null; name_by_user?: string | null; area_id?: string | null; manufacturer?: string | null; model?: string | null }
export interface AreaReg { area_id: string; name: string; floor_id?: string | null; icon?: string | null }
export interface FloorReg { floor_id: string; name: string; level?: number | null; icon?: string | null }

export interface Hass {
  states: Record<string, HassEntity>;
  entities?: Record<string, EntityReg>;
  devices?: Record<string, DeviceReg>;
  areas?: Record<string, AreaReg>;
  floors?: Record<string, FloorReg>;
  user?: HassUser;
  /** The user's sidebar setting; 'always_hidden' shows it as an overlay drawer. */
  dockedSidebar?: 'docked' | 'auto' | 'always_hidden';
  /** HA's own kiosk mode (no sidebar, no header). */
  kioskMode?: boolean;
  /** The actions HA offers, by domain (used to see whether optional rest_commands are installed). */
  services?: Record<string, Record<string, unknown>>;
  /** False while the socket to Home Assistant is down. */
  connected?: boolean;
  config: { time_zone: string; unit_system: { temperature: string }; /** 'RUNNING' once Home Assistant has started. */ state?: string; /** The integrations Home Assistant has loaded (the House chores check reads it). */ components?: string[] };
  callService(domain: string, service: string, data?: Record<string, unknown>, target?: unknown, notifyOnError?: boolean, returnResponse?: boolean): Promise<any>;
  callApi<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T>;
  /** A WebSocket command (public on the frontend's hass object), e.g. calendar/event/delete. */
  callWS<T>(msg: Record<string, unknown>): Promise<T>;
  /** The frontend's URL helper: a path from HA (e.g. a stream URL) as a full URL. */
  hassUrl?: (path: string) => string;
  auth?: { data?: { hassUrl?: string } };
  connection: {
    subscribeMessage<T>(cb: (msg: T) => void, msg: Record<string, unknown>): Promise<() => Promise<void>>;
    /** 'ready': the socket is back (also at the first connect). */
    addEventListener?(event: 'ready' | 'disconnected', cb: () => void): void;
    removeEventListener?(event: 'ready' | 'disconnected', cb: () => void): void;
  };
}

export interface Forecast {
  datetime: string;
  condition?: string;
  temperature: number;
  templow?: number;
  precipitation_probability?: number;
  precipitation?: number;
  wind_speed?: number;
  humidity?: number;
}

export interface CalEvent {
  calendar: string;
  summary: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location?: string;
  description?: string;
  uid?: string;
  recurrenceId?: string;
}
