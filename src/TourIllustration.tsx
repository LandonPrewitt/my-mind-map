import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import type { ShortcutScene } from "./gridShortcuts";

export type Scene = "node" | "together" | "map" | "ask" | "pieces" | "link" | "define" | "answer" |
  "properties" | "sources" | "direction" | "navigate" | "path" | "visual" | ShortcutScene;

const mint = "#98efd2", gold = "#ffd281", paper = "#f2fbff", night = "#123746";

// The same three objects move from a question to a model and finally a tiny experiment.
export function TourIllustration({ scene }: { scene: Scene }) {
  const reduced = useReducedMotion();
  const [example, setExample] = useState(0);
  const examples = scene === "pieces" ? ["Earth", "orbit", "Sun"] : ["One way", "Both ways", "Neither"];
  const [phase, setPhase] = useState(38);
  const spring = (delay: number) => reduced ? { duration: 0 } :
    { type: "spring" as const, stiffness: 180, damping: 14, delay };
  function planet(x: number, y: number, body: "Earth" | "Sun" | "Moon", delay = 0) {
    const sun = body === "Sun", moon = body === "Moon";
    const radius = moon ? 9 : 17;
    return (
      <g transform={`translate(${x} ${y})`}>
        <motion.g initial={reduced ? false : { scale: 0, rotate: -42 }}
          animate={{ scale: 1, rotate: 0 }} transition={spring(delay)}>
          {sun && Array.from({length: 12}, (_, i) => (
            <path key={i} d="M0 -22v-4" transform={`rotate(${i * 30})`} stroke={gold} strokeWidth="2.5" strokeLinecap="round" />
          ))}
          <circle r={radius} fill={sun ? gold : moon ? "#d9dcf4" : "#75c7fe"} />
          {!sun && !moon && <path d="M-15 -7Q-12 -14 -4 -16L2 -11 -5 -5 -3 1 -11 0ZM3 1L13 -6 16 3 9 11 4 13Z" fill="#156e65"/>}
          {moon && <path d="M1 -9A9 9 0 0 0 1 9Q-9 0 1 -9" fill="#949ec7"/>}
          {[-1, 1].map(i => <circle key={i} cx={i * radius * .32} cy="-2" r={moon ? 1 : 1.6} fill={night}/>)}
          <path d="M-3 3Q0 6 3 3" fill="none" stroke={night} strokeWidth="1.4" strokeLinecap="round"/>
        </motion.g>
      </g>
    );
  }
  function line(d: string, delay = .3) {
    return <motion.path d={d} fill="none" stroke={mint} strokeWidth="2" strokeLinecap="round"
      initial={reduced ? false : { pathLength: 0 }} animate={{ pathLength: 1 }}
      transition={reduced ? {duration: 0} : {duration: .65, delay}} />;
  }
  function label(x: number, y: number, text: string, delay = .45) {
    return <motion.text x={x} y={y} textAnchor="middle" fill={paper} fontSize="13" fontWeight="600"
      initial={reduced ? false : {opacity: 0, y: 6}} animate={{opacity: 1, y: 0}} transition={spring(delay)}>{text}</motion.text>;
  }
  const angle = phase * Math.PI / 180;
  const route = scene === "path";
  const relation = scene === "together" || scene === "link" || scene === "direction";
  const direction = scene === "direction";
  const pieces = scene === "pieces";
  const description = pieces
    ? examples[example] + (example === 1 ? " is a concept" : " is a thing")
    : direction
      ? ["Earth orbits the Sun", "Earth and the Sun pull on each other", "Earth and the Sun belong to the same system"][example]
      : undefined;
  const notes = scene === "define" || scene === "properties" || scene === "sources";
  return (
    <div className="mt-3 overflow-hidden rounded-xl bg-[#113643]">
      <svg role="img" aria-label={description} aria-hidden={!description}
        viewBox="0 0 320 98" className="block h-[clamp(68px,12dvh,112px)] w-full max-[880px]:h-[70px]">
        {Array.from({length: 23}, (_, i) => (
          <circle key={i} cx={(13 + i * 67) % 320} cy={(17 + i * 43) % 93} r={i % 3 ? 1 : 1.6} fill={paper} opacity=".3"/>
        ))}
        {scene === "node" ? <>
          {[0, 1].map(i => <motion.circle key={i} cx="160" cy="49" r="12" fill="none" stroke={mint} strokeWidth="2"
            initial={{opacity: 0}} animate={reduced ? {} : {r: [8,38], opacity: [1,0]}} transition={{duration:.5, delay:i*.28}} />)}
          <motion.g initial={reduced ? false : {scale:0}} animate={{scale:1}} transition={spring(.55)}>
            <rect x="94" y="26" width="132" height="46" rx="14" fill="#1e5261" stroke={mint} />
            {label(160,54,"Gravity",.7)}
          </motion.g>
        </> : scene === "map" || scene === "visual" ? <>
          <ellipse cx="160" cy="49" rx="109" ry="30" fill="none" stroke={mint} strokeOpacity=".55" strokeDasharray="4 5"/>
          {planet(160,49,"Sun")}
          <motion.g initial={scene === "visual" || reduced ? false : {x:-109,y:0}}
            animate={scene === "visual" ? {x:109*Math.cos(angle), y:30*Math.sin(angle)} :
              reduced ? {x:96,y:-16} : {x:[-109,-77,0,77,109,96],y:[0,21,30,21,0,-14]}}
            transition={{duration: reduced || scene === "visual" ? 0 : 2.3, ease:"easeInOut"}}>
            {planet(160,49,"Earth",.1)}
            {planet(190,53,"Moon",.35)}
          </motion.g>
        </> : scene === "ask" || scene === "answer" ? <>
          {planet(48,50,"Earth")}
          {["Why does Earth orbit the Sun?", ...(scene === "answer" ? ["Earth orbits the Sun due to gravity."] : [])].map((q,i) =>
            <motion.g key={q} initial={reduced ? false : {opacity:0,x:-18}} animate={{opacity:1,x:0}} transition={spring(.25 + i*.55)}>
              <rect x={77+i*10} y={(scene === "ask" ? 33 : 12)+i*41} width="221" height="32" rx="12" fill={i ? gold : mint}/>
              <text x={89+i*10} y={(scene === "ask" ? 54 : 33)+i*41} fill={night} fontWeight="600" fontSize={i ? "12" : "13"}>{q}</text>
            </motion.g>)}
        </> : notes ? <>
          {planet(56,48,"Earth")}
          {line("M77 48H103")}
          <rect x="103" y="12" width="175" height="74" rx="10" fill="#1e5261" stroke={mint}/>
          {label(190,35,scene==="define" ? "Earth" : scene==="properties" ? "Group: Planets" : "Sources & notes",.1)}
          {line("M124 49H254",.35)}{line("M124 61H231",.65)}
          {line("M244 69l5 5 12 -14",1.1)}
        </> : scene === "navigate" ? <motion.g initial={{x:0,scale:1}}
          animate={reduced ? {} : {x:[0,36,-20,0],scale:[1,1.22,1.1,1]}} transition={{duration:2.5}}>
          {line("M60 49L160 32 254 58")}{planet(60,49,"Moon")}{planet(160,32,"Earth",.2)}{planet(254,58,"Sun",.4)}
        </motion.g> : <>
          {(relation || route) && line(route ? "M56 46H136M184 46H244" : "M76 46H244")}
          {relation && example !== 2 && line("M236 39L244 46 236 53",.92)}
          {direction && example === 1 && line("M84 39L76 46 84 53",.92)}
          {pieces && <motion.rect width="78" height="86" rx="14" y="6" fill={mint} fillOpacity=".12"
            stroke={mint} initial={false} animate={{x:[9,121,236][example]}} transition={spring(0)} />}
          {planet(48,46,route ? "Moon" : "Earth")}
          {planet(275,46,"Sun",.3)}
          {label(48,83,route ? "Moon" : pieces ? "Thing" : "Earth")}{label(275,83,pieces ? "Thing" : "Sun",.6)}
          {route ? <>{planet(160,46,"Earth",.45)}{label(160,83,"Earth")}</> : <>
            {label(160,32,scene==="pieces" ? "an orbit" : direction ? ["orbits", "pull on each other", "same system"][example] : "orbits",.65)}
            {label(160, 70,scene==="pieces" ? "Concept" : scene==="together" ? "Why? Gravity!" : direction ? ["One way", "Both ways", "Association"][example] : "One way",.9)}
          </>}
        </>}
      </svg>
      {(pieces || direction) && (
        <div role="group" aria-label={pieces ? "Explore a word" : "Try a direction"}
          className="flex justify-center gap-2 px-2 pb-2">
          {examples.map((title, i) => (
            <button key={title} type="button" aria-pressed={example === i} onClick={() => setExample(i)}
              className="rounded-full border border-white/40 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-white/15 aria-pressed:bg-[#98efd2] aria-pressed:text-[#123746]">
              {title}
            </button>
          ))}
        </div>
      )}
      {scene === "visual" && <label className="flex items-center gap-3 px-4 pb-3 text-xs text-white">
        Move Earth
        <input type="range" min="0" max="360" value={phase} onChange={e=>setPhase(+e.target.value)}
          className="min-w-0 flex-1 cursor-pointer accent-[#98efd2]" />
      </label>}
    </div>
  );
}
