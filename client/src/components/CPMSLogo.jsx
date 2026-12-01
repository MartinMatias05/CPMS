import React, {useState} from 'react';
import './cpms-logo.css';

// Independent visual state: no navigation, network requests, or animation timer.
export function CPMSLogo({variant='rail', interactive=true}) {
  const [sharp, setSharp] = useState(false);
  const artwork = (
    <svg className="cpms-logo-art" viewBox="-6 0 112 100" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
      <g fill="#050505" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round">
        <rect x="1" y="73" width="10" height="4.5" rx="2.25" transform="rotate(-20 6 75)"/>
        <rect x="-2" y="82" width="15" height="4.5" rx="2.25" transform="rotate(-34 5 84)"/>
        <rect x="88" y="73" width="10" height="4.5" rx="2.25" transform="rotate(20 93 75)"/>
        <rect x="88" y="82" width="15" height="4.5" rx="2.25" transform="rotate(34 95 84)"/>
        <path d="M 21 8 C 22 4 27 3 30 7 L 51 30 Q 53 32 57 32 L 63 32 Q 65 32 68 29 L 85 16 Q 91 12 94 17 Q 96 20 95 24 L 89 51 Q 88 54 89 58 Q 94 76 80 85 Q 71 91 61 91 L 40 91 Q 18 91 10 74 Q 3 60 15 47 Q 18 43 18 37 L 19 31 Q 19 28 23 27 Q 16 24 19 21 Q 20 19 24 19 Q 18 16 20 12 Z"/>
      </g>
      <g fill="#fff">
        <path className="cpms-eye-left" d={sharp ? 'M 20 57 C 20 54 27 55 34 58 C 41 61 47 64 48 69 C 49 75 42 79 34 79 C 26 79 20 70 20 57 Z' : 'M 20 63 C 20 53 26 47 34 47 C 42 47 48 54 48 63 C 48 72 42 79 34 79 C 26 79 20 72 20 63 Z'}/>
        <path className="cpms-eye-right" d={sharp ? 'M 56 69 C 57 64 63 61 70 58 C 77 55 84 54 84 57 C 84 70 78 79 70 79 C 62 79 55 75 56 69 Z' : 'M 56 63 C 56 54 62 47 70 47 C 78 47 84 53 84 63 C 84 72 78 79 70 79 C 62 79 56 72 56 63 Z'}/>
      </g>
      <g fill="#050505">
        <ellipse className="cpms-pupil" cx="37" cy="64" rx="5.8" ry="10"/>
        <ellipse className="cpms-pupil" cx="67" cy="64" rx="5.8" ry="10"/>
      </g>
    </svg>
  );
  const className = `cpms-logo cpms-logo--${variant}${sharp ? ' is-sharp' : ''}`;
  if (!interactive) return <div className={className}>{artwork}</div>;
  return <button type="button" className={className} aria-label="Toggle CPMS logo expression" aria-pressed={sharp} title={sharp ? 'Switch to cute mode' : 'Switch to sharp mode'} onClick={()=>setSharp(value=>!value)}>{artwork}</button>;
}
