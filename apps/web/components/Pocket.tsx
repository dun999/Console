import { type SymbolName } from "@arunika/shared";
import { useId } from "react";

export function Mark({ size = 42 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size * 0.75}
      viewBox="0 0 48 36"
      fill="currentColor"
      aria-hidden
    >
      {Array.from({ length: 13 }, (_, i) => (
        <path
          key={i}
          transform={"rotate(" + (i * 15 - 90) + " 24 24)"}
          d="M22.5 1h3l-.6 11h-1.8z"
        />
      ))}
      <path d="M11 24a13 13 0 1 1 26 0zM1 26h46v3H1zm6 5h34v3H7z" />
    </svg>
  );
}

export function Glyph({ symbol }: { symbol: SymbolName }) {
  switch (symbol) {
    case "SOL":
      return (
        <path d="M-46-25l15-15h77L31-25zM-46-8h77L46 7h-77zm0 47 15-15h77L31 39z" />
      );
    case "USDC":
      return (
        <g
          stroke="currentColor"
          strokeWidth="7"
          strokeLinecap="round"
          fill="none"
        >
          <path d="M-19-43a47 47 0 0 0 0 86m38 0a47 47 0 0 0 0-86M16-14c-3-15-32-14-32 0C-16 4 17-3 17 12c0 17-30 19-34 2M0-34v8m0 52v8" />
        </g>
      );
    case "cbBTC":
      return (
        <path
          fillRule="evenodd"
          d="M-32-35h16v-12h8v12h9v-12h8v13c24 1 30 23 12 31 22 7 14 36-12 37v13H1V35h-9v12h-8V35h-16V24h9v-48h-9zm24 10v18C18-5 18-27-8-25zm0 28v21C23 27 25 1-8 3z"
        />
      );
    case "JUP":
      return (
        <g transform="rotate(28)">
          <path d="M-35-31Q0-64 35-31Q0-45-35-31zm-11 22 Q0-30 46-9L40-22Q0-35-40-22zM-46 0Q0-19 46 0L44 15Q0-8-44 15zm6 24Q0 4 40 24l-9 11Q0 18-31 35zM-23 41Q0 30 23 41Q0 54-23 41z" />
        </g>
      );
  }
}
const dyes = {
  SOL: ["#a784ce", "#8262a8", "#4d336c", "#39224f"],
  USDC: ["#7bb49a", "#4c8a71", "#1b5746", "#123d33"],
  cbBTC: ["#d58957", "#aa5939", "#803e2a", "#50261e"],
  JUP: ["#e67c59", "#cf5d43", "#a23c32", "#5a2525"],
};
// All geometry is authored here. The same token dies are reused at selector size.
export function Pocket({
  symbol = "SOL",
  handle = false,
}: {
  symbol?: SymbolName;
  handle?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const [light, mid, shade, ink] = dyes[symbol];
  const paint = (k: string) => "url(#" + id + k + ")";
  const gold = ["#fff6bd", "#ffd16a", "#ebab3e", "#a95c24"];
  const emit = (
    x: number,
    y: number,
    r: number,
    angle: number,
    ratio: number,
    primary = false,
  ) => {
    const colors =
      primary && symbol === "SOL"
        ? ["#fffee9", "#f6e9cf", "#d5c4bc", "#907e92"]
        : gold;
    return (
      <g
        transform={`translate(${x} ${y}) rotate(${angle}) scale(${r / 100} ${(r / 100) * ratio})`}
        stroke={ink}
        strokeWidth={primary ? 3 : 4}
      >
        <path
          d="M-100 0a100 100 0 0 0 200 0v15a100 100 0 0 1-200 0Z"
          fill={colors[3]}
        />
        {Array.from({ length: 31 }, (_, i) => {
          const x = (i - 15) * 6.5,
            y = Math.sqrt(10000 - x * x);
          return (
            <path
              key={i}
              d={`M${x} ${y}v13`}
              stroke={colors[1]}
              strokeWidth="2.6"
            />
          );
        })}
        <circle r="100" fill={colors[1]} />
        <circle r="92" stroke={colors[0]} strokeWidth="5" fill="none" />
        <circle r="81" fill={colors[2]} />
        <circle r="77" cy="3" stroke="none" fill={colors[1]} />
        <path
          fill={colors[0]}
          opacity=".62"
          stroke="none"
          d="M-77 1Q-77-39-50-56L50 60Q36 74 12 77ZM-36-66Q-29-71-21-71L73 31 64 46Z"
        />
        <circle r="86" fill="none" strokeWidth="2" strokeDasharray="1.5 5" />
        {primary ? (
          <g color={ink} fill={ink} stroke="none" transform="scale(1.12)">
            {handle ? (
              <text
                x="0"
                y="30"
                textAnchor="middle"
                fontSize="106"
                fontWeight="800"
              >
                @
              </text>
            ) : (
              <Glyph symbol={symbol} />
            )}
          </g>
        ) : (
          <g
            transform="translate(-56 -41) scale(2.32)"
            color={ink}
            stroke="none"
          >
            <Mark size={48} />
          </g>
        )}
      </g>
    );
  };
  return (
    <svg
      className="pocket"
      viewBox="0 0 600 530"
      aria-hidden
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <pattern
          id={id + "dot"}
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1" cy="1" r=".86" fill={ink} />
        </pattern>
        <linearGradient id={id + "face"} x1="0" x2="0.85" y1="0" y2="1">
          <stop stopColor={light} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
      </defs>
      <g transform="rotate(-12 301 347)" stroke={ink} strokeWidth="4">
        <path
          fill={shade}
          d="M95 244Q96 209 154 201L440 166Q482 162 491 203L511 401Q516 442 476 452L172 471Q121 473 113 429Z"
        />
        <path
          d="M119 247Q119 228 156 221L447 183Q468 183 471 205L480 345 124 354Z"
          fill={ink}
        />
        <path
          d="M144 211L440 175Q477 170 481 201"
          stroke={light}
          strokeWidth="2.5"
          strokeDasharray="7 6"
        />
        <path
          d="M160 243L179 144Q180 122 207 124L380 143Q408 147 404 173L376 291Z"
          fill="#f9e7bf"
        />
        <path
          d="M161 236L182 162Q184 144 207 146L393 179 357 310Z"
          fill={light}
        />
        <path
          d="M145 245L174 172Q181 156 198 161L380 208 341 312Z"
          fill="#ffbf63"
        />
        <path d="M151 246L183 174 364 218" strokeWidth="2" />
        <path d="M391 208l63-10q23-3 25 19l7 78-132-6Z" fill={mid} />
      </g>
      <g className="main-coin">{emit(340, 147, 119, -12, 0.926, true)}</g>
      <g transform="rotate(-12 301 347)" stroke={ink} strokeWidth="4">
        <path
          fill={shade}
          d="M94 236Q100 258 157 257L443 230Q467 229 472 255L502 427Q511 467 464 478L178 505Q124 510 116 464Z"
        />
        <path
          fill={paint("face")}
          d="M94 236Q99 256 152 248L432 224Q453 222 457 249L489 427Q495 458 455 464L176 492Q125 498 116 464Z"
        />
        <path
          d="M94 236Q109 280 135 297L164 490Q124 493 116 462Z"
          fill={shade}
          strokeWidth="2"
        />
        <path
          d="M139 262L431 237Q443 236 445 251L474 429Q475 446 454 450L177 478 159 476Z"
          strokeWidth="2"
          strokeDasharray="7 6"
        />
        <path
          d="M142 267L432 242Q440 241 440 251"
          stroke="#fff6d4"
          strokeWidth="2.5"
          opacity=".64"
        />
        <path
          d="M136 299Q247 409 479 373L489 429Q492 458 455 464L176 492Z"
          stroke="none"
          opacity=".4"
          fill={paint("dot")}
        />
        <g
          transform="translate(241 303) scale(2.8)"
          stroke="none"
          color={light}
        >
          <Mark size={48} />
        </g>
        <g transform="translate(241 299) scale(2.8)" stroke="none" color={ink}>
          <Mark size={48} />
        </g>
        <path
          d="M486 281q26-1 30 24l5 43q2 27-26 28l-73 4a46 46 0 1 1-4-91Z"
          fill={shade}
        />
        <path
          d="M486 275q26-1 30 24l5 43q2 21-26 22l-77 5a42 42 0 1 1-1-84Z"
          fill={mid}
        />
        <path
          d="M485 285l-67 10a32 32 0 1 0 0 64l72-5"
          strokeWidth="2"
          strokeDasharray="6 5"
        />
        <circle cx="418" cy="328" r="19" fill="#e49540" />
        <circle cx="417" cy="324" r="18" fill="#ffcf72" strokeWidth="3" />
        <path d="M407 318q4-6 11-5" stroke="#fff8dc" />
      </g>
      <g className="satellites">
        {emit(105, 119, 60, 33, 0.69)}
        {emit(513, 406, 60, -38, 0.51)}
      </g>
      <g stroke={ink} strokeWidth="4">
        <path d="M178 55l32 29m1-59 16 46m16-21-1 16M472 104l30-21m-21 45 54-12m-52 37 26 4M49 363l44-21m-14 41 18-18" />
        <path
          d="M45 171q-6 25 24 43M542 322q9-27-6-56m22 38q1-17-7-33"
          strokeWidth="2.5"
        />
      </g>
    </svg>
  );
}
