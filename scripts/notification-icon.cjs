// Android masks notification icons to a single tint. Keep the stripes transparent.
const sharp = require('sharp');
const path = require('node:path');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
<path fill="white" fill-rule="evenodd" d="M48 4 Q65 14 86 14 V36 Q86 72 48 93 Q10 72 10 36 V14 Q31 14 48 4Z
 M20 36 H30 V60 Q20 49 20 36Z M43 36 H53 V79 L48 82 L43 79Z M66 36 H76 Q76 49 66 60Z
 M21 22 Q48 15 75 22 V29 Q48 24 21 29Z"/></svg>`;
sharp(Buffer.from(svg)).png().toFile(path.resolve(__dirname,'../assets/images/notification.png'));
