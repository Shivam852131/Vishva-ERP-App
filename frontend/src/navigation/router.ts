import {
  CommonActions,
  StackActions,
  useNavigation,
  useRoute,
} from '@react-navigation/native';

import { navigationRef } from '@/src/navigation/navigation-ref';
import { getUser } from '@/src/api';
import { ROLE_DASHBOARDS, getDashboardRouteForRole } from '@/src/navigation/roleRoutes';

export { ROLE_DASHBOARDS, getDashboardRouteForRole };

type Params = Record<string, string | number | boolean | undefined>;

type PendingNavigation = {
  path: string;
  replace: boolean;
  extraParams?: Params;
} | null;

let pendingNavigation: PendingNavigation = null;

/** Flush any navigation requested before NavigationContainer.onReady fired. */
export function flushPendingNavigation() {
  if (!pendingNavigation || !navigationRef.isReady()) return;
  const next = pendingNavigation;
  pendingNavigation = null;
  navigateTo(next.path, next.replace, next.extraParams);
}

const ROOT_GROUPS: Record<string, string> = {
  '/(student)/dashboard': '/(student)',
  '/(student)/timetable': '/(student)',
  '/(student)/assignments': '/(student)',
  '/(student)/ai': '/(student)',
  '/(student)/profile': '/(student)',
  '/(faculty)/dashboard': '/(faculty)',
  '/(faculty)/classes': '/(faculty)',
  '/(faculty)/assignments': '/(faculty)',
  '/(faculty)/ai': '/(faculty)',
  '/(faculty)/profile': '/(faculty)',
  '/(parent)/dashboard': '/(parent)',
  '/(parent)/attendance': '/(parent)',
  '/(parent)/fees': '/(parent)',
  '/(parent)/ai': '/(parent)',
  '/(parent)/profile': '/(parent)',
  '/(college_admin)/dashboard': '/(college_admin)',
  '/(college_admin)/users': '/(college_admin)',
  '/(college_admin)/attendance': '/(college_admin)',
  '/(college_admin)/academics': '/(college_admin)',
  '/(college_admin)/reports': '/(college_admin)',
  '/(college_admin)/profile': '/(college_admin)',
  '/(super_admin)/dashboard': '/(super_admin)',
  '/(super_admin)/colleges': '/(super_admin)',
  '/(super_admin)/users': '/(super_admin)',
  '/(super_admin)/reports': '/(super_admin)',
  '/(super_admin)/profile': '/(super_admin)',
  '/(staff)/dashboard': '/(staff)',
  '/(staff)/ops': '/(staff)',
  '/(staff)/chat': '/(staff)',
  '/(staff)/notifications': '/(staff)',
  '/(staff)/profile': '/(staff)',
};

// Root group of the last screen we navigated to, e.g. '/(student)'. Used as the
// first-choice destination when `back()` has no history to pop (FUNC-004).
let lastRootGroup: string | null = null;

// FUNC-004: `back()` used to do nothing when the stack had no history, leaving
// the user stuck on a screen with a back button (deep links, cold starts, or
// screens mounted as the initial route). Fall back to the current group's
// dashboard, then to the signed-in user's role dashboard, then to /login.
async function navigateToRootFallback() {
  if (!navigationRef.isReady()) return;

  let target = lastRootGroup ? `${lastRootGroup}/dashboard` : null;

  if (!target) {
    try {
      const user = await getUser();
      target = (user?.role && ROLE_DASHBOARDS[user.role]) || null;
    } catch {
      target = null;
    }
  }

  if (!target) target = '/login';

  // Already on the destination (e.g. back() pressed on a dashboard) — no-op.
  // (navigationRef is created without a RootParamList, so getCurrentRoute()
  // types its return as `never` — narrow it structurally here.)
  const current = (navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name;
  if (current === target) return;

  const { pathname, params } = parsePath(target);
  const group = ROOT_GROUPS[pathname];

  // Use CommonActions.navigate (not StackActions.replace): the current route
  // may live in a different stack, where a replace action would be dropped.
  navigationRef.dispatch(
    group
      ? CommonActions.navigate(group, { screen: pathname, params })
      : CommonActions.navigate(pathname, params),
  );
}

function parsePath(path: string) {
  const [pathname, queryString] = path.split('?');
  const params: Params = {};

  if (queryString) {
    const search = new URLSearchParams(queryString);
    search.forEach((value, key) => {
      params[key] = value;
    });
  }

  return { pathname, params };
}

function navigateTo(path: string, replace = false, extraParams?: Params) {
  if (!navigationRef.isReady()) {
    pendingNavigation = { path, replace, extraParams };
    return;
  }

  const { pathname, params } = parsePath(path);
  const mergedParams = { ...params, ...(extraParams || {}) };
  const group = ROOT_GROUPS[pathname];
  if (group) lastRootGroup = group;

  if (replace && Object.keys(mergedParams).length === 0) {
    const current = (navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name;
    if (current === pathname) {
      return;
    }
  }

  if (replace && (pathname === '/login' || pathname === '/landing')) {
    navigationRef.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: pathname, params: mergedParams }],
      }),
    );
    return;
  }

  if (group) {
    navigationRef.dispatch(
      replace
        ? StackActions.replace(group, { screen: pathname, params: mergedParams })
        : CommonActions.navigate(group, { screen: pathname, params: mergedParams }),
    );
    return;
  }

  navigationRef.dispatch(
    replace
      ? StackActions.replace(pathname, mergedParams)
      : CommonActions.navigate(pathname, mergedParams),
  );
}

export const router = {
  push(path: string, params?: Params) {
    navigateTo(path, false, params);
  },
  replace(path: string, params?: Params) {
    navigateTo(path, true, params);
  },
  back() {
    if (navigationRef.isReady() && navigationRef.canGoBack()) {
      navigationRef.goBack();
      return;
    }
    // No history to pop — send the user somewhere useful instead of dead-ending.
    void navigateToRootFallback();
  },
};

export function useRouter() {
  const navigation = useNavigation();

  return {
    push(path: string, params?: Params) {
      navigateTo(path, false, params);
    },
    replace(path: string, params?: Params) {
      navigateTo(path, true, params);
    },
    back() {
      if (navigation.canGoBack()) {
        navigation.goBack();
        return;
      }
      // Same no-history fallback as the module-level router.back().
      void navigateToRootFallback();
    },
  };
}

export function useLocalSearchParams<T extends Params>() {
  const route = useRoute();
  return (route.params || {}) as T;
}
