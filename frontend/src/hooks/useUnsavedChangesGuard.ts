import { useContext, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

type BeforeRemoveEvent = {
  preventDefault: () => void;
  data: { action: any };
};

/**
 * FUNC-006: prompts before leaving a screen with unsaved edits.
 *
 * React Navigation fires `beforeRemove` on any removal (header back, swipe
 * back, `router.back()`, gesture). With `dirty === true` the listener calls
 * `e.preventDefault()` and shows a confirm; choosing "Discard" replays the
 * original action. With `dirty === false` no listener is registered at all.
 *
 * The navigation prop is read from `NavigationContext` rather than through
 * `useNavigation()` so a screen rendered outside a NavigationContainer (unit
 * tests, isolated mounts) gets a no-op instead of a thrown error.
 *
 * Note: it only guards navigation, not tab switches (tabs are not removed),
 * and it does not apply to in-screen modals — those never navigate.
 */
export function useUnsavedChangesGuard(
  dirty: boolean,
  options: { title?: string; message?: string } = {},
) {
  const navigation = useContext(NavigationContext);
  const title = options.title;
  const message = options.message;

  useEffect(() => {
    if (!dirty || !navigation) return;

    const unsubscribe = navigation.addListener('beforeRemove', (e: BeforeRemoveEvent) => {
      e.preventDefault();
      Alert.alert(
        title || 'Discard changes?',
        message || 'You have unsaved changes. If you leave now they will be lost.',
        [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
        ],
        { cancelable: true },
      );
    });

    return unsubscribe;
  }, [navigation, dirty, title, message]);
}

export default useUnsavedChangesGuard;

/**
 * Signature form of the same guard for screens whose "initial" values arrive
 * asynchronously (prefill from an API) or are awkward to compare field-by-field.
 *
 * Pass a stable string of the form values plus `ready` (false until the form
 * has been populated). The first ready signature becomes the baseline; the
 * guard then fires whenever the current signature differs from it.
 */
export function useUnsavedChangesGuardSignature(signature: string, ready = true) {
  const baselineRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (baselineRef.current === null) baselineRef.current = signature;
  }, [ready, signature]);

  useUnsavedChangesGuard(Boolean(ready) && baselineRef.current !== null && baselineRef.current !== signature);
}
