import { useEffect } from 'react';
import { useSpring, useTransform, motion } from 'framer-motion';

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  className?: string;
  prefix?: string;
  suffix?: string;
}

export default function AnimatedNumber({
  value,
  decimals = 0,
  className,
  prefix = '',
  suffix = '',
}: AnimatedNumberProps) {
  // 纯 spring 参数，不再混入 duration（framer 的 spring 会忽略 duration）
  const spring = useSpring(value, {
    stiffness: 80,
    damping: 20,
  });

  const display = useTransform(spring, (current) => current.toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }));

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return (
    <span className={`tabular-nums ${className ?? ''}`}>
      {prefix}
      <motion.span>{display}</motion.span>
      {suffix}
    </span>
  );
}
