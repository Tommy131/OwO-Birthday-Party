function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const MOCK_POLAROID_ART = {
  // Portrait 420x580
  candleCake: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 580">
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#3b1d36"/>
          <stop offset="100%" stop-color="#881337"/>
        </linearGradient>
      </defs>
      <rect width="420" height="580" fill="url(#g1)"/>
      <circle cx="95" cy="110" r="52" fill="#fbbf24" opacity="0.24"/>
      <circle cx="340" cy="140" r="70" fill="#f472b6" opacity="0.20"/>
      <rect x="85" y="335" width="250" height="120" rx="18" fill="#fef3c7"/>
      <rect x="85" y="335" width="250" height="30" rx="12" fill="#f472b6"/>
      <rect x="152" y="250" width="14" height="85" rx="5" fill="#fff"/>
      <rect x="203" y="236" width="14" height="99" rx="5" fill="#fff"/>
      <rect x="254" y="250" width="14" height="85" rx="5" fill="#fff"/>
      <ellipse cx="159" cy="233" rx="10" ry="16" fill="#fbbf24"/>
      <ellipse cx="210" cy="219" rx="11" ry="18" fill="#fbbf24"/>
      <ellipse cx="261" cy="233" rx="10" ry="16" fill="#fbbf24"/>
      <text x="210" y="420" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="700" fill="#881337">HAPPY BIRTHDAY</text>
    </svg>
  `),
  // Square 500x500
  cheersTable: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <defs>
        <linearGradient id="g2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1e1b4b"/>
          <stop offset="100%" stop-color="#7b2cbf"/>
        </linearGradient>
      </defs>
      <rect width="500" height="500" fill="url(#g2)"/>
      <circle cx="150" cy="160" r="90" fill="#f06292" opacity="0.25"/>
      <circle cx="360" cy="195" r="105" fill="#fbbf24" opacity="0.22"/>
      <rect x="115" y="220" width="90" height="145" rx="18" transform="rotate(-12 160 292)" fill="#fde68a"/>
      <rect x="295" y="220" width="90" height="145" rx="18" transform="rotate(12 340 292)" fill="#fbcfe8"/>
      <circle cx="250" cy="165" r="24" fill="#fbbf24"/>
      <text x="250" y="438" text-anchor="middle" font-family="sans-serif" font-size="21" font-weight="700" fill="#fff">PROST · CHEERS · 干杯 · BERSULANG</text>
    </svg>
  `),
  // Wide Panoramic 720x380
  munichNight: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 380">
      <rect width="720" height="380" fill="#182039"/>
      <circle cx="590" cy="85" r="34" fill="#fde68a"/>
      <polygon points="80,310 140,145 200,310" fill="#334155"/>
      <polygon points="220,310 295,105 370,310" fill="#475569"/>
      <polygon points="400,310 470,135 540,310" fill="#334155"/>
      <rect x="0" y="305" width="720" height="75" fill="#c2185b" opacity="0.86"/>
      <text x="360" y="350" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="700" fill="#fff">MUNICH ROOFTOP PANORAMA</text>
    </svg>
  `),
  // Standard Landscape 600x450
  werewolfNight: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450">
      <rect width="600" height="450" fill="#140f1f"/>
      <circle cx="300" cy="155" r="78" fill="#fbbf24" opacity="0.92"/>
      <circle cx="330" cy="135" r="65" fill="#140f1f"/>
      <polygon points="180,360 250,235 300,295 350,235 420,360" fill="#7b2cbf"/>
      <circle cx="255" cy="300" r="8" fill="#f06292"/>
      <circle cx="345" cy="300" r="8" fill="#f06292"/>
      <text x="300" y="410" text-anchor="middle" font-family="sans-serif" font-size="25" font-weight="700" fill="#fde68a">WEREWOLF NIGHT</text>
    </svg>
  `),
  // Tall Portrait 440x560
  friendsPicnic: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 560">
      <rect width="440" height="560" fill="#ecfdf5"/>
      <rect x="0" y="360" width="440" height="200" fill="#047857" opacity="0.88"/>
      <circle cx="120" cy="120" r="48" fill="#fbbf24"/>
      <rect x="95" y="375" width="250" height="90" rx="14" fill="#c2185b"/>
      <rect x="125" y="392" width="190" height="56" rx="8" fill="#fef3c7"/>
      <text x="220" y="250" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="700" fill="#065f46">FRIENDS REUNION</text>
    </svg>
  `),
  // Landscape 640x420
  fireworksFinale: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
      <rect width="640" height="420" fill="#231924"/>
      <circle cx="215" cy="145" r="68" stroke="#f06292" stroke-width="6" stroke-dasharray="14 10" fill="none"/>
      <circle cx="425" cy="165" r="82" stroke="#fbbf24" stroke-width="6" stroke-dasharray="16 12" fill="none"/>
      <circle cx="320" cy="235" r="52" stroke="#c084fc" stroke-width="5" stroke-dasharray="10 8" fill="none"/>
      <text x="320" y="375" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="700" fill="#fde68a">MAKE A WISH ✨</text>
    </svg>
  `),
};
