import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { SurakshaMark } from '../SurakshaMark';

/** Scroll-linked brand transition; contains no controls or emergency information. */
export function SafetyBridge() {
  const stage = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: stage, offset: ['start end', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, .45, .75, 1], [.65, 1.1, 1.25, .85]);
  const rotate = useTransform(scrollYProgress, [0, .55, 1], [-14, 0, 8]);
  const y = useTransform(scrollYProgress, [0, 1], [90, -90]);
  return <section ref={stage} className="safety-bridge" aria-label="Connected campus safety">
    <div className="safety-bridge-sticky">
      <motion.div className="safety-bridge-mark" aria-hidden="true" style={reduced ? undefined : { scale, rotate, y }}>
        <SurakshaMark size={360}/>
      </motion.div>
      <p>Every report.<br/><span>A connected response.</span></p>
    </div>
  </section>;
}
