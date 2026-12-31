/** What the AI needs to know to choose the songs of a party. Same shape as in lib/party.ts. */
export interface Party {
  type: string;
  ages: [number, number][];
  notes: string;
  hours: number; // how long it lasts; 0: not said
}

export const PARTY_HOURS = [2, 4, 6, 8];

export const PARTY_TYPES = [
  { name: "Fiesta de 15", words: /\b(15|quince)\b|quincea/ },
  { name: "Casamiento", words: /casamiento|boda/ },
  { name: "Cumpleaños", words: /cumple/ },
  { name: "Fiesta retro", words: /retro|\b[6-9]0s?\b|ochent|novent|setent/ },
  { name: "Fiesta electrónica", words: /electronic|techno|house|rave/ },
  { name: "Fiesta infantil", words: /infantil|\bnin[oa]s?\b|chicos/ },
  { name: "Fiesta latina", words: /latin|tropical|cumbi|salsa|reggaeton/ },
  { name: "Fin de año", words: /fin de ano|ano nuevo|navidad/ },
];

export const AGE_GROUPS: { name: string; range: [number, number] }[] = [
  { name: "Niños (hasta 12)", range: [4, 12] },
  { name: "13 a 17", range: [13, 17] },
  { name: "18 a 29", range: [18, 29] },
  { name: "30 a 44", range: [30, 44] },
  { name: "45 a 59", range: [45, 59] },
  { name: "60 o más", range: [60, 80] },
];

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Whether a request is about a whole party, and not just some music. */
export const isPartyRequest = (text: string) =>
  /\bfiestas?\b|cumpleanos|casamiento|\bbodas?\b|quinceanera/.test(plain(text));

export const guessPartyType = (text: string) => PARTY_TYPES.find((t) => t.words.test(plain(text)))?.name ?? "";
