// Vibración corta al agregar una carta (en iPhone y Android usa el motor háptico del teléfono)
import { isNative } from './payments.js';

export async function tap(strength = 'light') {
  try {
    if (isNative()) {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
      await Haptics.impact({ style: strength === 'heavy' ? ImpactStyle.Heavy : ImpactStyle.Light });
      return;
    }
    navigator.vibrate?.(strength === 'heavy' ? [20, 40, 30] : 25);
  } catch { /* sin vibración: no pasa nada */ }
}
