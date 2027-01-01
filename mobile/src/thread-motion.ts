import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, I18nManager } from "react-native";

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      pending = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (pending) setReduced(value);
    });
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

// Navigation owns the destination. Keep the outgoing layer just for painting.
// Restarting timing on the same native value preserves its position on reversal.
export function useThreadLayer<T>(destination: T | undefined, geometry: string, reduced: boolean) {
  const [retained, retain] = useState(destination);
  const [progress] = useState(() => new Animated.Value(destination === undefined ? 0 : 1, { useNativeDriver: true }));
  const previous = useRef({ destination, geometry, reduced });
  const [moving, setMoving] = useState(false);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { destination, geometry, reduced };
    const toValue = destination === undefined ? 0 : 1;
    if (geometry !== last.geometry || reduced !== last.reduced || destination === last.destination) {
      progress.setValue(toValue);
      retain(destination);
      setMoving(false);
      return;
    }
    if (destination !== undefined) retain(destination);
    setMoving(true);
    const animation = Animated.timing(progress, {
      toValue,
      duration: reduced ? 120 : toValue ? 300 : 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    let current = true;
    animation.start(() => {
      if (!current) return;
      retain(destination);
      setMoving(false);
    });
    return () => {
      current = false;
      animation.stop();
    };
  }, [destination, geometry, progress, reduced]);

  function style(width: number) {
    if (reduced) return { opacity: progress };
    const translateX = progress.interpolate({
      inputRange: [0, 1],
      outputRange: [I18nManager.isRTL ? -width : width, 0],
    });
    return { transform: [{ translateX }] };
  }
  return { value: destination ?? retained, moving: moving || destination !== retained, style };
}
