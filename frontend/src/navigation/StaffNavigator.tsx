import React from 'react';
import { View, Text } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { CreditCard, Home, Library, Bus, MessageSquare, Bell, User, Briefcase } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../providers/AuthContext';
import { theme } from '../theme';
import { getResponsiveTabOptions } from './tabOptions';

import CollegeAdminPaymentsScreen from '../../app/(college_admin)/payments';
import HostelScreen from '../../app/hostel';
import LibraryScreen from '../../app/library';
import TransportScreen from '../../app/transport';
import ChatScreen from '../../app/chat';
import NotificationsScreen from '../../app/notifications';
import StaffProfileScreen from '../../app/(student)/profile';
import StaffOperationsTab from '../screens/staff/StaffOperationsTab';

const Tabs = createBottomTabNavigator();

function TabIcon({ Icon, color, size, focused }: { Icon: React.ElementType; color: string; size: number; focused?: boolean }) {
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 2,
        borderRadius: theme.radius.pill,
        backgroundColor: focused ? theme.colors.brandTertiary : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon color={color} size={size} strokeWidth={focused ? 2.4 : 1.8} />
    </View>
  );
}

function TabLabel({ title, color, focused }: { title: string; color: string; focused: boolean }) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      style={{
        fontSize: 10,
        fontWeight: focused ? '800' : '600',
        color,
        textAlign: 'center',
      }}
    >
      {title}
    </Text>
  );
}

export default function StaffTabNavigator() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const tabOptions = getResponsiveTabOptions(insets);

  const role = user?.role;
  const workspaceMeta =
    role === 'accountant'
      ? { title: 'Payments', Icon: CreditCard, Component: CollegeAdminPaymentsScreen, accent: '#DB2777' }
      : role === 'librarian'
        ? { title: 'Library', Icon: Library, Component: LibraryScreen, accent: '#059669' }
        : role === 'transport'
          ? { title: 'Transport', Icon: Bus, Component: TransportScreen, accent: '#0284C7' }
          : { title: 'Hostel', Icon: Home, Component: HostelScreen, accent: '#D97706' };

  const WorkspaceComponent = workspaceMeta.Component;

  return (
    <Tabs.Navigator screenOptions={{ ...tabOptions, tabBarActiveTintColor: workspaceMeta.accent }}>
      <Tabs.Screen
        name="/(staff)/dashboard"
        component={WorkspaceComponent}
        options={{
          title: workspaceMeta.title,
          tabBarLabel: ({ color, focused }) => <TabLabel title={workspaceMeta.title} color={color} focused={focused} />,
          tabBarIcon: ({ color, size, focused }) => <TabIcon Icon={workspaceMeta.Icon} color={color} size={size} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="/(staff)/ops"
        component={StaffOperationsTab}
        options={{
          title: 'Desk',
          tabBarLabel: ({ color, focused }) => <TabLabel title="Desk" color={color} focused={focused} />,
          tabBarIcon: ({ color, size, focused }) => <TabIcon Icon={Briefcase} color={color} size={size} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="/(staff)/chat"
        component={ChatScreen}
        options={{
          title: 'Messages',
          tabBarLabel: ({ color, focused }) => <TabLabel title="Messages" color={color} focused={focused} />,
          tabBarIcon: ({ color, size, focused }) => <TabIcon Icon={MessageSquare} color={color} size={size} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="/(staff)/notifications"
        component={NotificationsScreen}
        options={{
          title: 'Alerts',
          tabBarLabel: ({ color, focused }) => <TabLabel title="Alerts" color={color} focused={focused} />,
          tabBarIcon: ({ color, size, focused }) => <TabIcon Icon={Bell} color={color} size={size} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="/(staff)/profile"
        component={StaffProfileScreen}
        options={{
          title: 'Profile',
          tabBarLabel: ({ color, focused }) => <TabLabel title="Profile" color={color} focused={focused} />,
          tabBarIcon: ({ color, size, focused }) => <TabIcon Icon={User} color={color} size={size} focused={focused} />,
        }}
      />
    </Tabs.Navigator>
  );
}
