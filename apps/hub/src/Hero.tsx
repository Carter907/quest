import { INSTRUCTIONS } from './links';
import Link from './Link';

export default function Hero() {
  return (
    <section className="relative border-b border-border">
      <Painting />
      <div className="relative z-10 mx-auto max-w-5xl px-4 pt-16 pb-[290px] sm:px-6 md:pb-18">
        <div className="max-w-[500px]">
          <h1 className="font-editorial text-[34px] leading-[1.1] font-bold tracking-tight text-main md:text-[42px]">
            Graphs to read and practice with
          </h1>
          <p className="mt-4.5 text-base leading-relaxed">
            Every graph here is a set of linked study guides with practice questions, shared by its author. Each one opens
            as its own website, with no account or download.
          </p>
          <Link href={INSTRUCTIONS} className="btn btn-secondary btn-lg mt-6.5 border-muted text-main">
            Add a Graph
          </Link>
        </div>
      </div>
    </section>
  );
}

/** The landing page's painted valley, from apps/site/index.html, without the stars and trees that would be behind the text. */
function Painting() {
  return (
    <div className="landscape" aria-hidden="true">
        <svg className="hub-art" viewBox="0 0 1600 640" fill="none">
          <defs>
            {/* Uneven, hand-cut edges: broad wobble, then fine roughness */}
            <filter id="art-edges" filterUnits="userSpaceOnUse" x="-1200" y="-40" width="4100" height="720" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="2" seed="3" result="wobble" />
              <feDisplacementMap in="SourceGraphic" in2="wobble" scale="9.6" xChannelSelector="R" yChannelSelector="G" result="cut" />
              <feTurbulence type="fractalNoise" baseFrequency="0.12" numOctaves="2" seed="4" result="rough" />
              <feDisplacementMap in="cut" in2="rough" scale="2.4" xChannelSelector="R" yChannelSelector="G" />
            </filter>
            {/* Trees are 100 units tall and stand on 0,0. The group using them sets the leaf color. */}
            <g id="art-tree">
              <path d="M-4.7 4 H4.7 V-42 H-4.7 Z" className="art-trunk" />
              <path d="M-36 -56 C-38.2 -86 -18 -100 0 -100 S38.9 -84 36 -54 S14.4 -24 0 -25 S-33.8 -28 -36 -56 Z" />
            </g>
            <g id="art-pine">
              <path d="M-3 4 H3 V-20 H-3 Z" className="art-trunk" />
              <path d="M0 -100 Q11.4 -55 20.9 -11 Q0 -3 -20.9 -11 Q-11.4 -55 0 -100 Z" />
            </g>
          </defs>

          <g filter="url(#art-edges)">
            {/* Sky */}
            <g className="art-dot">
              <circle cx="1040" cy="96" r="3" />
              <circle cx="1150" cy="196" r="2.4" />
              <circle cx="1236" cy="58" r="2.2" />
              <circle cx="1530" cy="84" r="3" />
              <circle cx="1760" cy="130" r="3" />
            </g>
            <circle cx="1345" cy="172" r="100" className="art-halo" />
            <polygon points="1345,104 1363,154 1413,172 1363,190 1345,240 1327,190 1277,172 1327,154" className="art-star" />

            {/* Far ridge */}
            <path d="M-1200 560 C-600 520 0 560 420 536 S900 440 1100 404 S1300 420 1400 412 S1700 340 1900 380 S2500 430 2900 410 V760 H-1200 Z" className="art-far" />
            <g className="art-tree-mid">
              <use href="#art-pine" transform="translate(1190 412) scale(0.46)" />
              <use href="#art-pine" transform="translate(1216 416) scale(0.62)" />
              <use href="#art-pine" transform="translate(1244 416) scale(0.4)" />
              <use href="#art-pine" transform="translate(1500 404) scale(0.56)" />
              <use href="#art-pine" transform="translate(1524 400) scale(0.4)" />
            </g>

            {/* Right hill */}
            <path d="M1130 760 C1240 560 1420 440 1640 420 S2300 440 2900 450 V760 Z" className="art-mid" />
            <g className="art-tree-mid">
              <use href="#art-tree" transform="translate(1500 482) scale(0.7)" />
              <use href="#art-tree" transform="translate(1546 470) scale(0.92)" />
              <use href="#art-tree" transform="translate(1600 466) scale(0.74)" />
              <use href="#art-tree" transform="translate(1700 462) scale(0.96)" />
              <use href="#art-tree" transform="translate(1770 462) scale(0.7)" />
            </g>
            <path d="M1262 650 L1265 645 L1270 638 L1276 630 L1283 621 L1291 612 L1298 602 L1306 593 L1314 583 L1321 575 L1327 568 L1334 561 L1341 555 L1348 548 L1356 542 L1364 537 L1371 531 L1378 525 L1384 520 L1389 514 L1394 508 L1396 500 L1395 493 L1392 487 L1389 482 L1385 478 L1381 474 L1377 471 L1375 467 L1373 464 L1372 461 L1371 457 L1371 453 L1371 448 L1371 442 L1372 437 L1373 432 L1373 427 L1374 423 L1375 419 L1375 417 L1372 413 L1369 415 L1368 418 L1367 422 L1366 426 L1365 430 L1364 436 L1362 441 L1361 447 L1360 452 L1360 458 L1360 463 L1362 469 L1365 474 L1368 478 L1372 482 L1375 487 L1377 490 L1379 494 L1379 496 L1379 498 L1378 500 L1376 504 L1373 508 L1367 513 L1361 518 L1354 523 L1346 528 L1337 534 L1329 540 L1321 546 L1313 552 L1305 560 L1297 568 L1288 577 L1280 586 L1271 595 L1263 604 L1256 612 L1249 620 L1243 626 L1238 630 Z" className="art-path" />

            {/* Left hill */}
            <path d="M-1200 610 C-500 580 300 590 640 556 S960 470 1090 474 S1290 540 1420 600 S1500 700 1520 760 H-1200 Z" className="art-hill" />
            <path d="M730 711 L738 706 L748 701 L760 694 L774 687 L788 680 L803 672 L819 664 L834 658 L850 651 L864 646 L879 642 L894 639 L911 636 L928 634 L945 632 L962 631 L980 630 L997 628 L1014 627 L1031 625 L1048 623 L1066 620 L1084 618 L1103 616 L1121 614 L1138 611 L1154 609 L1169 606 L1182 604 L1193 601 L1203 598 L1211 595 L1218 591 L1223 585 L1227 578 L1229 571 L1228 564 L1226 559 L1223 554 L1220 549 L1214 544 L1207 541 L1200 538 L1192 535 L1184 532 L1176 529 L1169 526 L1163 523 L1159 520 L1157 518 L1157 518 L1157 516 L1157 514 L1157 511 L1159 508 L1160 504 L1162 500 L1164 497 L1165 493 L1166 491 L1162 482 L1154 485 L1153 487 L1151 489 L1149 492 L1147 496 L1144 500 L1141 505 L1139 511 L1138 517 L1139 523 L1143 530 L1148 534 L1155 538 L1162 541 L1170 545 L1177 548 L1185 551 L1192 555 L1197 558 L1200 565 L1201 567 L1201 569 L1200 569 L1200 569 L1201 569 L1200 571 L1198 573 L1193 576 L1187 579 L1177 582 L1165 584 L1151 586 L1135 588 L1118 590 L1100 592 L1082 594 L1064 596 L1046 597 L1029 599 L1012 601 L995 602 L978 603 L960 604 L943 605 L925 606 L907 607 L890 609 L873 611 L856 614 L839 618 L821 623 L804 629 L787 636 L771 643 L755 650 L741 656 L729 662 L719 666 L710 669 Z" className="art-path" />
            <g className="art-tree-mid">
              <use href="#art-tree" transform="translate(1010 494) scale(0.78)" />
              <use href="#art-tree" transform="translate(1052 488) scale(1.04)" />
              <use href="#art-tree" transform="translate(1098 490) scale(0.7)" />
            </g>
            <ellipse cx="886" cy="606" rx="43" ry="6" className="art-shadow" />
            <rect x="850" y="546" width="60" height="60" rx="10" className="art-red" />
            <ellipse cx="1302" cy="592" rx="29" ry="4" className="art-shadow" />
            <rect x="1278" y="552" width="40" height="40" rx="6" className="art-green" />
            <ellipse cx="1451" cy="482" rx="19" ry="3" className="art-shadow" />
            <rect x="1435" y="456" width="26" height="26" rx="4" className="art-blue" />

            {/* Foreground trees frame both sides */}
            <path d="M1360 760 C1420 640 1520 596 1660 590 S2400 600 2900 590 V760 Z" className="art-tree-mid" />
            <g className="art-tree-front">
              <use href="#art-tree" transform="translate(1580 648) scale(2.5)" />
              <use href="#art-tree" transform="translate(1700 652) scale(3.8)" />
              <use href="#art-tree" transform="translate(1840 650) scale(3.2)" />
              <use href="#art-tree" transform="translate(1478 654) scale(1.2)" />
            </g>
            <path d="M-1200 640 C-600 622 0 634 420 622 S800 640 960 640 S1400 606 1700 596 S2400 610 2900 600 V760 H-1200 Z" className="art-near" />
          </g>
        </svg>
    </div>
  );
}
