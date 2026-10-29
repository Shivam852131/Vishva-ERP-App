import { theme } from '@/src/theme';

export type Step = 'welcome' | 'liveness' | 'capture' | 'enroll' | 'verify_test' | 'success';

export type LivenessChallenge = 'align' | 'blink' | 'turn' | 'smile' | 'done';

export const { width: SCREEN_WIDTH } = theme.screen;
