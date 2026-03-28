// ============================================================
// App.tsx - Navigation principale
// ============================================================

import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { View, ActivityIndicator, Text, StyleSheet } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';

import { useAuthStore, useNotificationsStore, api } from './src/store';
import { Colors, Fonts } from './src/theme';

// Screens
import LoginScreen from './src/screens/LoginScreen';
import CatalogScreen from './src/screens/CatalogScreen';
import InvoicesScreen from './src/screens/InvoicesScreen';
import MessagingScreen from './src/screens/MessagingScreen';
import AgentScreen from './src/screens/AgentScreen';

// ============================================================
// Placeholder screens (à développer)
// ============================================================

function HomeScreen() {
  return (
    <View style={placeholderStyles.container}>
      <Text style={placeholderStyles.emoji}>🍷</Text>
      <Text style={placeholderStyles.title}>Tableau de bord</Text>
      <Text style={placeholderStyles.subtitle}>Promotions, suggestions personnalisées, actualités</Text>
    </View>
  );
}

function OrdersScreen() {
  return (
    <View style={placeholderStyles.container}>
      <Text style={placeholderStyles.emoji}>📦</Text>
      <Text style={placeholderStyles.title}>Mes Commandes</Text>
      <Text style={placeholderStyles.subtitle}>Historique et suivi de vos commandes</Text>
    </View>
  );
}

function ProfileScreen() {
  const { profile, logout } = useAuthStore();
  return (
    <View style={placeholderStyles.container}>
      <Text style={placeholderStyles.emoji}>👤</Text>
      <Text style={placeholderStyles.title}>{profile?.full_name || 'Mon Compte'}</Text>
      <Text style={placeholderStyles.subtitle}>{profile?.company_name}</Text>
    </View>
  );
}

// ============================================================
// NAVIGATION
// ============================================================

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function MainTabs() {
  const { unreadCount } = useNotificationsStore();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.darkCard,
          borderTopColor: Colors.darkBorder,
          borderTopWidth: 1,
          height: 85,
          paddingBottom: 20,
          paddingTop: 8,
        },
        tabBarActiveTintColor: Colors.gold,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 10,
          letterSpacing: 0.5,
          marginTop: 2,
        },
        tabBarIcon: ({ focused, color, size }) => {
          const icons: Record<string, { active: any; inactive: any }> = {
            Home: { active: 'home', inactive: 'home-outline' },
            Catalog: { active: 'wine', inactive: 'wine-outline' },
            Orders: { active: 'bag', inactive: 'bag-outline' },
            Invoices: { active: 'document-text', inactive: 'document-text-outline' },
            Agent: { active: 'sparkles', inactive: 'sparkles-outline' },
            Messaging: { active: 'chatbubbles', inactive: 'chatbubbles-outline' },
            Profile: { active: 'person', inactive: 'person-outline' },
          };
          const iconSet = icons[route.name];
          return <Ionicons name={focused ? iconSet?.active : iconSet?.inactive} size={24} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Accueil' }} />
      <Tab.Screen name="Catalog" component={CatalogScreen} options={{ title: 'Catalogue' }} />
      <Tab.Screen name="Orders" component={OrdersScreen} options={{ title: 'Commandes' }} />
      <Tab.Screen name="Invoices" component={InvoicesScreen} options={{ title: 'Factures' }} />
      <Tab.Screen
        name="Agent"
        component={AgentScreen}
        options={{
          title: 'Vincent',
          tabBarActiveTintColor: Colors.gold,
          tabBarIcon: ({ focused, color }) => (
            <View style={{ position: 'relative' }}>
              <Ionicons name={focused ? 'sparkles' : 'sparkles-outline'} size={24} color={color} />
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="Messaging"
        component={MessagingScreen}
        options={{ title: 'Messages', tabBarBadge: unreadCount > 0 ? unreadCount : undefined }}
      />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profil' }} />
    </Tab.Navigator>
  );
}

// ============================================================
// ROOT APP
// ============================================================

export default function App() {
  const { token, isLoading, loadSession } = useAuthStore();
  const { fetchNotifications } = useNotificationsStore();

  useEffect(() => {
    loadSession();
    setupNotifications();
  }, []);

  useEffect(() => {
    if (token) {
      fetchNotifications();
      const interval = setInterval(fetchNotifications, 30000);
      return () => clearInterval(interval);
    }
  }, [token]);

  const setupNotifications = async () => {
    if (Device.isDevice) {
      const { status } = await Notifications.requestPermissionsAsync();
      if (status === 'granted') {
        const token = (await Notifications.getExpoPushTokenAsync()).data;
        const { updateProfile } = useAuthStore.getState();
        if (useAuthStore.getState().token) {
          await updateProfile({ push_token: token }).catch(() => {});
        }
      }
    }

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.dark, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 48, marginBottom: 16 }}>🍷</Text>
        <ActivityIndicator color={Colors.gold} size="large" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!token
          ? <Stack.Screen name="Login" component={LoginScreen} />
          : <Stack.Screen name="Main" component={MainTabs} />
        }
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const placeholderStyles = StyleSheet.create({
  container: {
    flex: 1, backgroundColor: Colors.dark,
    alignItems: 'center', justifyContent: 'center',
    padding: 40,
  },
  emoji: { fontSize: 56, marginBottom: 16 },
  title: {
    color: Colors.cream, fontSize: Fonts.size.xxl,
    fontWeight: '300', letterSpacing: 3, marginBottom: 12, textAlign: 'center',
  },
  subtitle: {
    color: Colors.textMuted, fontSize: Fonts.size.md,
    textAlign: 'center', lineHeight: 24,
  },
});
