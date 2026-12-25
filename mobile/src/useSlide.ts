import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";
import { motion } from "./tokens";

export function useReducedMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let current = true;
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      current = false;
      setReduce(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (current) setReduce(value);
    });
    return () => {
      current = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

// Logical visibility changes immediately. Only the outgoing content lives
// until the native transform finishes. Never restart for a data refresh.
export function useSlide<T>(target: T | undefined, geometry: string, instant: boolean, distance: number) {
  const open = target !== undefined;
  const drawer = distance < 0;
  const [state, setState] = useState({ geometry, open, content: target, moving: false });
  const { content, moving } = state;
  const [position] = useState(() => new Animated.Value(open ? 1 : 0));
  const [opacity] = useState(() => new Animated.Value(open ? 1 : 0));

  // Resolve a resize in the same render, before the old layout can paint.
  if (state.geometry !== geometry || (instant && moving) || state.open !== open) {
    const animate = !instant && state.geometry === geometry && state.open !== open;
    setState({ geometry, open, moving: animate, content: animate && !open ? content : target });
  } else if (open && content !== target) {
    setState({ ...state, content: target });
  }

  useLayoutEffect(() => {
    const toValue = open ? 1 : 0;
    if (!moving) {
      position.setValue(toValue);
      if (drawer) opacity.setValue(toValue);
      return;
    }
    const slide = Animated.timing(position, {
      toValue,
      useNativeDriver: true,
      duration: drawer ? motion.rail : motion.layout,
      easing: Easing.bezier(...motion.easeLayout),
    });
    const fade =
      drawer &&
      Animated.timing(opacity, {
        toValue,
        useNativeDriver: true,
        duration: motion.scrim,
        easing: Easing.bezier(...motion.easeStandard),
      });
    let current = true;
    if (fade) fade.start();
    slide.start(({ finished }) => {
      if (!current || !finished) return;
      setState((prev) => ({ ...prev, moving: false, content: open ? prev.content : undefined }));
    });
    return () => {
      current = false;
      slide.stop();
      if (fade) fade.stop();
    };
  }, [moving, open, drawer, position, opacity]);

  const translateX = useMemo(
    () =>
      position.interpolate({
        inputRange: [0, 1],
        outputRange: [distance, 0],
      }),
    [position, distance],
  );
  return { content, opacity, translateX };
}
