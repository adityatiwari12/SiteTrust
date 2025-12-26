import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { sqliteService } from './src/database/sqlite-service';
import './src/i18n/index'; // Initialize i18n

// Screens
import { HomeScreen } from './src/screens/HomeScreen';
import { DPRCaptureScreen } from './src/screens/DPRCaptureScreen';
import { DPRHistoryScreen } from './src/screens/DPRHistoryScreen';
import { DPRDetailScreen } from './src/screens/DPRDetailScreen';
import { AttendanceScreen } from './src/screens/AttendanceScreen';
import { MaterialFlowScreen } from './src/screens/MaterialFlowScreen';
import { NakshaViewerScreen } from './src/screens/NakshaViewerScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { authService } from './src/services/auth-service';
import { syncService } from './src/services/sync-service';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

function TabNavigator() {
    return (
        <Tab.Navigator
            screenOptions={({ route }) => ({
                tabBarIcon: ({ focused, color, size }) => {
                    let iconName: any;
                    if (route.name === 'Home') iconName = focused ? 'home' : 'home-outline';
                    else if (route.name === 'Attendance') iconName = focused ? 'people' : 'people-outline';
                    else if (route.name === 'DPR') iconName = focused ? 'camera' : 'camera-outline';
                    else if (route.name === 'Material') iconName = focused ? 'cube' : 'cube-outline';
                    else if (route.name === 'Naksha') iconName = focused ? 'map' : 'map-outline';
                    return <Ionicons name={iconName} size={size} color={color} />;
                },
                tabBarActiveTintColor: '#2563eb',
                tabBarInactiveTintColor: '#64748b',
                headerShown: false,
                tabBarLabelStyle: { fontSize: 10, fontWeight: '500' },
                tabBarStyle: {
                    height: 65,
                    paddingBottom: 10,
                    paddingTop: 8,
                    borderTopColor: '#f1f5f9',
                    elevation: 12,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: -3 },
                    shadowOpacity: 0.1,
                    shadowRadius: 6,
                }
            })}
        >
            <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Home' }} />
            <Tab.Screen name="Attendance" component={AttendanceScreen} />
            <Tab.Screen name="DPR" component={DPRCaptureScreen} options={{ title: 'Progress' }} />
            <Tab.Screen name="Material" component={MaterialFlowScreen} options={{ title: 'Material' }} />
            <Tab.Screen name="Naksha" component={NakshaViewerScreen} options={{ title: 'Drawings' }} />
        </Tab.Navigator>
    );
}

export default function App() {
    const [isReady, setIsReady] = useState(false);
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        initializeApp();
    }, []);

    const initializeApp = async () => {
        try {
            // Initialize database
            await sqliteService.init();

            // Initialize Sync Service
            syncService.init();

            // Check for active session
            const hasSession = await authService.restoreSession();
            setIsLoggedIn(hasSession);

            setIsReady(true);
        } catch (err) {
            console.error('App initialization error:', err);
            setIsReady(true);
        }
    };

    if (!isReady) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#2563eb" />
                <Text style={styles.loadingText}>Initializing SiteTrust...</Text>
            </View>
        );
    }

    if (!isLoggedIn) {
        return (
            <>
                <StatusBar style="dark" />
                <LoginScreen onLoginSuccess={() => setIsLoggedIn(true)} />
            </>
        );
    }

    return (
        <>
            <StatusBar style="dark" />
            <NavigationContainer>
                <Stack.Navigator screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="MainTabs" component={TabNavigator} />
                    <Stack.Screen
                        name="MaterialFlow"
                        component={MaterialFlowScreen}
                        options={{ headerShown: true, title: 'Material Log' }}
                    />
                    <Stack.Screen
                        name="NakshaViewer"
                        component={NakshaViewerScreen}
                        options={{ headerShown: true, title: 'Drawings' }}
                    />
                    <Stack.Screen
                        name="DPRHistory"
                        component={DPRHistoryScreen}
                        options={{ headerShown: true, title: 'DPR History' }}
                    />
                    <Stack.Screen
                        name="DPRDetail"
                        component={DPRDetailScreen}
                        options={{ headerShown: true, title: 'Report Details' }}
                    />
                    <Stack.Screen
                        name="DPRCapture"
                        component={DPRCaptureScreen}
                        options={{ headerShown: true, title: 'Report Progress' }}
                    />
                </Stack.Navigator>
            </NavigationContainer>
        </>
    );
}

const styles = StyleSheet.create({
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#ffffff'
    },
    loadingText: {
        marginTop: 16,
        fontSize: 16,
        color: '#6b7280'
    },
    errorText: {
        fontSize: 16,
        color: '#ef4444',
        textAlign: 'center',
        padding: 24
    }
});
