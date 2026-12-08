import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { INTRO_FPS, INTRO_FRAMES } from './introFrames';

const HOLD_MS = 250;

/** Plays the Z logo clip once on a black screen, then calls onDone. The clip is 438x388 and is scaled without stretching. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const { width } = useWindowDimensions();
  const w = Math.min(width * 0.8, 520);
  const h = (w * 388) / 438;
  useEffect(() => {
    if (i < INTRO_FRAMES.length - 1) {
      const t = setTimeout(() => setI(i + 1), 1000 / INTRO_FPS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(onDone, HOLD_MS);
    return () => clearTimeout(t);
  }, [i, onDone]);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }]} pointerEvents="auto">
      <Image source={INTRO_FRAMES[i]} style={{ width: w, height: h }} resizeMode="contain" fadeDuration={0} />
    </View>
  );
}
