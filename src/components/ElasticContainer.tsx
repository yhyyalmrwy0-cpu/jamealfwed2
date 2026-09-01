import React, { useRef, useEffect } from 'react';
import { motion, useSpring, useTransform } from 'motion/react';

interface ElasticContainerProps {
  children: React.ReactNode;
  className?: string;
  id?: string;
  style?: React.CSSProperties;
  /** Elastic response multiplier. Default is 0.48 for buttery and fluid feel */
  elasticity?: number;
  /** Maximum stretch offset in pixels. Default is 60 */
  maxStretch?: number;
  /** Enable stretch at top (default true) */
  stretchTop?: boolean;
  /** Enable stretch at bottom (default true) */
  stretchBottom?: boolean;
}

/**
 * Ultra-smooth, progressive rubber-band curve:
 * Maintains strict lateral and border boundary anchoring without edge detachment.
 */
function computeRubberBand(deltaY: number, max: number, elasticity: number): number {
  const sign = Math.sign(deltaY);
  const absDelta = Math.abs(deltaY);
  const stretch = (absDelta * elasticity) / (1 + (absDelta * 0.006));
  return sign * Math.min(max, stretch);
}

/**
 * ElasticContainer provides an ultra-smooth, lightweight mobile-native rubber-band / elastic stretch
 * overscroll effect for the entire content view or lists.
 * Snaps back with fast, high-quality spring physics without delaying interactions or blocking native scroll.
 */
export const ElasticContainer: React.FC<ElasticContainerProps> = ({
  children,
  className = '',
  id,
  style,
  elasticity = 0.52,
  maxStretch = 65,
  stretchTop = true,
  stretchBottom = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  
  // Spring animation for smooth, fluid, and natural snapback with anchored edges
  const yOffset = useSpring(0, {
    stiffness: 360,
    damping: 30,
    mass: 0.4,
  });

  // Keep top & bottom extremities 100% stationary and pinned at the borders:
  // When pulling down (yOffset >= 0), anchor origin is 'top center' (y=0 top border never moves)
  // When pulling up (yOffset < 0), anchor origin is 'bottom center' (bottom border never moves)
  const transformOrigin = useTransform(yOffset, (val) => (val >= 0 ? 'top center' : 'bottom center'));

  // Fluid elastic expansion through the interior content (منزل ومطلع)
  const scaleY = useTransform(yOffset, (val) => {
    if (val === 0) return 1;
    const abs = Math.abs(val);
    return 1 + Math.min(0.065, (abs / 750));
  });

  const touchStartY = useRef<number>(0);
  const touchStartX = useRef<number>(0);
  const isDragging = useRef<boolean>(false);
  const lastWheelTime = useRef<number>(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let startY = 0;
    let startX = 0;
    let isTracking = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startY = e.touches[0].clientY;
      startX = e.touches[0].clientX;
      touchStartY.current = startY;
      touchStartX.current = startX;
      isTracking = true;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isTracking || e.touches.length !== 1) return;
      const currentY = e.touches[0].clientY;
      const currentX = e.touches[0].clientX;
      const deltaY = currentY - startY;
      const deltaX = currentX - startX;

      // Only engage if movement is vertical
      if (Math.abs(deltaY) < Math.abs(deltaX) * 0.7 && !isDragging.current) {
        return;
      }

      const winScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const currentScrollTop = el.scrollTop > 0 ? el.scrollTop : winScrollY;
      const winHeight = window.innerHeight || document.documentElement.clientHeight;
      const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      const isAtTop = currentScrollTop <= 0;
      const isAtBottom = (el.scrollHeight > el.clientHeight && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) ||
                         (winHeight + winScrollY >= docHeight - 2);

      // Stretch at top (pulling down) - immediately responds from first pixel
      if (isAtTop && deltaY > 0 && stretchTop) {
        // Prevent native browser pull-to-refresh reload
        if (e.cancelable) {
          e.preventDefault();
        }
        const stretch = computeRubberBand(deltaY, maxStretch, elasticity);
        yOffset.jump(stretch);
        isDragging.current = true;
      } 
      // Stretch at bottom (pulling up)
      else if (isAtBottom && deltaY < 0 && stretchBottom) {
        if (e.cancelable) {
          e.preventDefault();
        }
        const stretch = computeRubberBand(deltaY, maxStretch, elasticity);
        yOffset.jump(stretch);
        isDragging.current = true;
      } else {
        if (isDragging.current) {
          yOffset.set(0);
          isDragging.current = false;
        }
      }
    };

    const handleTouchEnd = () => {
      isTracking = false;
      if (isDragging.current || yOffset.get() !== 0) {
        isDragging.current = false;
        yOffset.set(0);
      }
    };

    // Trackpad / Wheel gentle elastic bounce at boundaries
    const handleWheel = (e: WheelEvent) => {
      const winScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const currentScrollTop = el.scrollTop > 0 ? el.scrollTop : winScrollY;
      const winHeight = window.innerHeight || document.documentElement.clientHeight;
      const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      const isAtTop = currentScrollTop <= 0;
      const isAtBottom = (el.scrollHeight > el.clientHeight && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) ||
                         (winHeight + winScrollY >= docHeight - 2);

      const now = Date.now();
      if ((isAtTop && e.deltaY < 0 && stretchTop) || (isAtBottom && e.deltaY > 0 && stretchBottom)) {
        if (now - lastWheelTime.current > 120) {
          const impulse = e.deltaY < 0 ? Math.min(22, Math.abs(e.deltaY) * 0.22) : -Math.min(22, Math.abs(e.deltaY) * 0.22);
          yOffset.jump(impulse);
          setTimeout(() => {
            yOffset.set(0);
          }, 35);
          lastWheelTime.current = now;
        }
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    el.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
      el.removeEventListener('wheel', handleWheel);
    };
  }, [elasticity, maxStretch, stretchTop, stretchBottom, yOffset]);

  return (
    <div
      ref={containerRef}
      id={id}
      style={style}
      className={`elastic-scroll-wrapper relative w-full overflow-hidden ${className}`}
    >
      <motion.div
        style={{
          scaleY,
          transformOrigin,
          willChange: 'transform',
        }}
        className="w-full min-h-full"
      >
        {children}
      </motion.div>
    </div>
  );
};

export default ElasticContainer;

