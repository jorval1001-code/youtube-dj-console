/** Inside the Android TV app (android-tv/). TVs have slow processors: the screen is refreshed less often. */
export const IS_TV = navigator.userAgent.includes("DJConsoleTV");

/** Phones and tablets, told by the touch screen: with "desktop site" on, the browser says it is a computer. */
export const IS_PHONE = !IS_TV && matchMedia("(pointer: coarse)").matches;
