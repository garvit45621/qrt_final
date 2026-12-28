import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useScroll, useTransform } from 'framer-motion';

export function AnimatedIntro() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 85%', 'end 40%'] });
  const words = 'From the first report to the next response. Keep campus safety connected.'.split(' ');
  return <section ref={ref} className="intro-statement"><p>{words.map((word, index) => <IntroWord key={index} word={word} index={index} total={words.length} progress={scrollYProgress}/>)}</p><span className="intro-connector" aria-hidden="true"/></section>;
}
function IntroWord({ word, index, total, progress }: { word: string; index: number; total: number; progress: ReturnType<typeof useMotionValue<number>> }) {
  const opacity = useTransform(progress, [index / total, Math.min(1, (index + 2) / total)], [.14, 1]);
  const reduce = useReducedMotion();
  return <motion.span style={{ opacity: reduce ? 1 : opacity, color: 'inherit', display: 'inline-block', marginRight: '.24em' }}>{word}</motion.span>;
}
export function RotatingPhrase() {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();
  const phrases = ['security teams', 'QRT responders', 'campus administrators'];
  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % phrases.length), 3000);
    return () => clearInterval(timer);
  }, [reduce]);
  return <p>A dedicated workspace for <span className="rotating-phrase"><AnimatePresence mode="wait" initial={false}><motion.strong key={index} initial={reduce ? false : { y: 16, opacity: 0, filter: 'blur(5px)' }} animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }} exit={reduce ? { opacity: 1 } : { y: -16, opacity: 0, filter: 'blur(5px)' }} transition={{ duration: reduce ? 0 : .35 }}>{phrases[index]}.</motion.strong></AnimatePresence></span></p>;
}
