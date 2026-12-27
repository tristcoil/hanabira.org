// The kitsune: a white Inari fox with vermilion markings, a red bib with a
// little bell, and a flame-tipped tail. Drawn facing right, feet on y = 0.

export const FOX = `
  <g class="kr-fox-tail">
    <path class="c-fox" d="M-26 -30C-40 -30 -56 -36 -64 -50C-72 -64 -70 -82 -60 -92C-60 -80 -54 -70 -46 -64C-40 -58 -32 -48 -26 -42Z"/>
    <path class="c-foxm" d="M-60 -92C-66 -86 -69.5 -78 -68 -69C-64 -76 -60 -80 -55 -82C-57 -85 -59 -88 -60 -92Z"/>
    <animateTransform attributeName="transform" type="rotate" values="0 -27 -34;-6 -27 -34;0 -27 -34;4 -27 -34;0 -27 -34" dur="3s" repeatCount="indefinite"/>
  </g>
  <path class="c-foxs" d="M-16 -26L-10.5 -26L-11 -1L-16.5 -1ZM15 -27L20.5 -27L20 -1L14.5 -1Z"/>
  <path class="c-fox" d="M-30 -32C-32 -43 -20 -48 -4 -48.5C12 -49 24 -47 30 -41C34 -36 33 -29 28 -26C20 -23 8 -24 0 -24L-18 -24C-26 -24 -29 -27 -30 -32Z"/>
  <path class="c-fox" d="M-31 -33C-29 -25 -26 -22 -23 -20L-22 -3C-20 -2.5 -18.5 -1 -18.5 0L-28 0L-28 -3C-30 -12 -32 -22 -31 -33ZM22 -31L28.5 -31L29 -3C31 -2.5 32.5 -1 32.5 0L23 0L23 -3Z"/>
  <path class="c-fox" d="M22 -40C24 -48 28 -54 33 -58L31.5 -76L41 -64.5L46 -65L53.5 -78L54.5 -61.5C58 -57.5 62 -54.5 67 -52.5C69.5 -51.5 69.5 -48 67 -47C61 -45 55 -44 49 -42C43 -39.5 36 -35 30 -32Z"/>
  <path class="c-foxs" d="M40 -48C48 -50 58 -50.5 67 -47C61 -45 55 -44 49 -42C45 -40.5 41 -38.5 37 -36.5C38 -41 39 -45 40 -48Z"/>
  <path class="c-foxm" d="M24.5 -41C30 -39 38 -40 45 -43.5C44 -35.5 38.5 -29.5 31 -28C27 -31 24.8 -35.5 24.5 -41Z"/>
  <circle class="c-suzu" cx="34.5" cy="-32" r="2.6"/>
  <path class="c-foxm" d="M33.5 -71.5L39 -65L34.2 -63.8ZM52 -72.5L52.6 -63.4L48.4 -64.3Z"/>
  <path class="c-foxm" d="M43.5 -60.6C47 -64 52 -64.3 56.5 -60.8C52 -62.2 47.5 -62 43.5 -60.6Z"/>
  <g transform="translate(49.1 -58.6)"><path class="c-foxd" d="M-3.3 0C-1.3 -2 1.7 -2 3.3 -.1C1.1 1.1 -1.1 1.1 -3.3 0Z"><animateTransform attributeName="transform" type="scale" values="1 1;1 1;1 .1;1 1" keyTimes="0;.92;.96;1" dur="5s" repeatCount="indefinite"/></path></g>
  <circle class="c-foxd" cx="67.6" cy="-49.6" r="2.3"/>`;
