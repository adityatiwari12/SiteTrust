import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { sqliteService } from '../database/sqlite-service';
import { authService } from '../services/auth-service';
import { permissionService } from '../services/permission-service';
import { syncService } from '../services/sync-service';
import { mockDataService } from '../services/mock-data-service';
import { workdayService } from '../services/workday-service';
import { analyticsEngine, SiteAnalytics } from '../services/analytics-engine';
import type { UserRole, SyncStatus } from '../types/models';

export const HomeScreen: React.FC = () => {
    const navigation = useNavigation<any>();
    const [role, setRole] = useState<UserRole>('labour');
    const [isSyncing, setIsSyncing] = useState(false);
    const [stats, setStats] = useState({
        pendingDPRs: 0,
        pendingAttendance: 0,
        pendingMaterials: 0,
        pendingMedia: 0
    });
    const [recentActivity, setRecentActivity] = useState<any[]>([]);
    const [siteStats, setSiteStats] = useState<SiteAnalytics | null>(null);
    const [activeSites, setActiveSites] = useState<any[]>([]);

    useEffect(() => {
        loadData();
        // Initial sync attempt
        syncService.startSync();
    }, []);

    const loadData = async () => {
        // Load Role
        const currentRole = authService.getRole();
        setRole(currentRole);

        // Load Stats
        const syncStats = await sqliteService.getSyncStats();
        setStats({
            pendingDPRs: syncStats.pending_dprs,
            pendingAttendance: syncStats.pending_attendance,
            pendingMaterials: syncStats.pending_materials,
            pendingMedia: syncStats.pending_media
        });

        // Load Analytics from Engine
        const analytics = await analyticsEngine.calculateStats();
        setSiteStats(analytics);

        // Load Recent Activity (DPR, Attendance, Material)
        const [recentDPRs, recentAttendance, recentMaterial] = await Promise.all([
            sqliteService.getDPRs(5),
            sqliteService.getAttendanceLogs(undefined, 5),
            sqliteService.getMaterialTransactions(5)
        ]);

        const combined = [
            ...recentDPRs.map(d => ({ ...d, type: 'DPR', time: d.captured_at })),
            ...recentAttendance.map(a => ({ ...a, type: 'Attendance', time: a.event_at })),
            ...recentMaterial.map(m => ({ ...m, type: 'Material', time: m.transaction_at }))
        ].sort((a, b) => b.time - a.time).slice(0, 8);

        // Load Active Sites
        const projects = await sqliteService.getProjects(4);
        setActiveSites(projects);

        setRecentActivity(combined);
    };

    const handleSync = async () => {
        if (isSyncing) return;
        setIsSyncing(true);
        try {
            await syncService.startSync();
            await loadData();
        } finally {
            setIsSyncing(false);
        }
    };

    const handlePopulateDemoData = async () => {
        Alert.alert(
            'Demo Mode',
            'Populate app with 14 days of realistic Indian site data?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Populate',
                    onPress: async () => {
                        setIsSyncing(true);
                        const success = await mockDataService.populateAll();
                        setIsSyncing(false);
                        if (success) {
                            Alert.alert('Success', 'App populated with demo data!');
                            loadData();
                        } else {
                            Alert.alert('Error', 'Failed to populate demo data.');
                        }
                    }
                }
            ]
        );
    };

    const handleLogout = async () => {
        Alert.alert(
            'Logout',
            'Are you sure you want to logout?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Logout',
                    style: 'destructive',
                    onPress: async () => {
                        await authService.logout();
                        // App.tsx auth guard will handle redirect
                        // But we need to trigger a state update in App.tsx somehow?
                        // For now we rely on a restart, OR we can expose a listener.
                        // Ideally App.tsx checks on focus, but simplified:
                        Alert.alert('Logged Out', 'Please restart the app to login again.');
                    }
                }
            ]
        );
    };

    const FeatureCard = ({ title, subtitle, icon, color, onPress, badge }: any) => (
        <TouchableOpacity style={styles.card} onPress={onPress}>
            <View style={[styles.iconContainer, { backgroundColor: `${color}15` }]}>
                <Ionicons name={icon} size={32} color={color} />
            </View>
            <View style={styles.cardContent}>
                <Text style={styles.cardTitle}>{title}</Text>
                <Text style={styles.cardSubtitle}>{subtitle}</Text>
            </View>
            {badge > 0 && (
                <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badge}</Text>
                </View>
            )}
            <Ionicons name="chevron-forward" size={20} color="#cbd5e1" />
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View style={styles.headerLeft}>
                    <TouchableOpacity onLongPress={handlePopulateDemoData}>
                        <View style={styles.logoContainer}>
                            <Ionicons name="shield-checkmark" size={24} color="#2563eb" />
                        </View>
                    </TouchableOpacity>
                    <View>
                        <Text style={styles.greeting}>Hello, {permissionService.getRoleName(role)}</Text>
                        <Text style={styles.date}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
                    </View>
                </View>
                <View style={styles.headerRight}>
                    <TouchableOpacity
                        style={styles.headerIconButton}
                        onPress={handleSync}
                        disabled={isSyncing}
                    >
                        <Ionicons
                            name="sync-outline"
                            size={24}
                            color={isSyncing ? "#2563eb" : "#64748b"}
                        />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.headerIconButton} onPress={handleLogout}>
                        <Ionicons name="notifications-outline" size={24} color="#64748b" />
                    </TouchableOpacity>
                </View>
            </View>

            <ScrollView style={styles.content} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                {activeSites.length > 0 && (
                    <View style={styles.sitesSection}>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Active Sites</Text>
                            <Ionicons name="business" size={20} color="#64748b" />
                        </View>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sitesScroll}>
                            {activeSites.map(site => (
                                <View key={site.id} style={styles.siteProgressCard}>
                                    <View style={styles.siteHeader}>
                                        <Text style={styles.siteName}>{site.name}</Text>
                                        <View style={[styles.statusBadge, { backgroundColor: site.status === 'delayed' ? '#fef2f2' : '#f0fdf4' }]}>
                                            <Text style={[styles.statusText, { color: site.status === 'delayed' ? '#ef4444' : '#10b981' }]}>
                                                {site.status === 'delayed' ? 'Delayed' : 'On Track'}
                                            </Text>
                                        </View>
                                    </View>
                                    <Text style={styles.siteLocation}>{site.location}</Text>
                                    <View style={styles.progressContainer}>
                                        <View style={styles.progressBarBg}>
                                            <View style={[styles.progressBarFill, { width: `${site.progress}%`, backgroundColor: site.status === 'delayed' ? '#ef4444' : '#2563eb' }]} />
                                        </View>
                                        <Text style={styles.progressValue}>{site.progress}%</Text>
                                    </View>
                                    <Text style={styles.progressLabel}>Completion Progress</Text>
                                </View>
                            ))}
                        </ScrollView>
                    </View>
                )}

                <View style={styles.analyticsSection}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Construction Analytics</Text>
                        <Ionicons name="analytics" size={20} color="#64748b" />
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.analyticsScroll}>
                        <View style={[styles.analyticsCard, { borderLeftColor: '#2563eb' }]}>
                            <Text style={styles.analyticsLabel}>Productivity</Text>
                            <Text style={styles.analyticsValue}>{siteStats?.productivity || 0}%</Text>
                            <Text style={[styles.analyticsTrend, { color: '#10b981' }]}>↑ Stable</Text>
                        </View>
                        <View style={[styles.analyticsCard, { borderLeftColor: '#10b981' }]}>
                            <Text style={styles.analyticsLabel}>Active Labour</Text>
                            <Text style={styles.analyticsValue}>{siteStats?.activeLabour || 0}</Text>
                            <Text style={styles.analyticsSubtext}>Engaged today</Text>
                        </View>
                        <View style={[styles.analyticsCard, { borderLeftColor: '#f59e0b' }]}>
                            <Text style={styles.analyticsLabel}>Idle Risk</Text>
                            <Text style={styles.analyticsValue}>{siteStats?.idleLaborRisk || 0}</Text>
                            <Text style={styles.analyticsSubtext}>Work zones</Text>
                        </View>
                        <View style={[styles.analyticsCard, { borderLeftColor: siteStats?.materialHealth === 'Risk' ? '#ef4444' : '#10b981' }]}>
                            <Text style={styles.analyticsLabel}>Mat. Health</Text>
                            <Text style={styles.analyticsValue}>{siteStats?.materialHealth || '...'}</Text>
                            <Text style={styles.analyticsSubtext}>Inventory risk</Text>
                        </View>
                    </ScrollView>
                </View>

                {(role === 'engineer' || role === 'thekedaar') && siteStats && (
                    <View style={styles.billingSection}>
                        <Text style={styles.sectionTitle}>Event-Derived Billing (Today)</Text>
                        <View style={styles.billingCard}>
                            <View style={styles.billingRow}>
                                <Text style={styles.billingLabel}>Base Labour & Material</Text>
                                <Text style={styles.billingValue}>₹{siteStats.derivedBilling.base.toLocaleString()}</Text>
                            </View>
                            <View style={styles.billingRow}>
                                <Text style={styles.billingLabel}>GST (18%)</Text>
                                <Text style={styles.billingValue}>₹{siteStats.derivedBilling.tax.toLocaleString()}</Text>
                            </View>
                            <View style={[styles.billingRow, styles.billingTotalRow]}>
                                <Text style={styles.billingTotalLabel}>Total Payables</Text>
                                <Text style={styles.billingTotalValue}>₹{siteStats.derivedBilling.total.toLocaleString()}</Text>
                            </View>
                            <View style={styles.billingAlert}>
                                <Ionicons name="information-circle" size={16} color="#0369a1" />
                                <Text style={styles.billingAlertText}>Derived from append-only site events.</Text>
                            </View>
                        </View>
                    </View>
                )}
                <Text style={styles.sectionTitle}>Daily Tasks</Text>

                {permissionService.canViewScreen('DPRCapture') && (
                    <View style={styles.featureRow}>
                        <View style={{ flex: 1 }}>
                            <FeatureCard
                                title="Daily Progress"
                                subtitle="Capture site photos & progress"
                                icon="camera"
                                color="#2563eb"
                                onPress={() => navigation.navigate('DPRCapture')}
                                badge={stats.pendingDPRs}
                            />
                        </View>
                        <TouchableOpacity
                            style={styles.historyButton}
                            onPress={() => navigation.navigate('DPRHistory')}
                        >
                            <Ionicons name="time" size={24} color="#2563eb" />
                            <Text style={styles.historyButtonText}>History</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {permissionService.canViewScreen('Attendance') && (
                    <FeatureCard
                        title="Attendance"
                        subtitle="Log worker check-ins"
                        icon="people"
                        color="#10b981"
                        onPress={() => navigation.navigate('Attendance')}
                        badge={stats.pendingAttendance}
                    />
                )}

                <Text style={styles.sectionTitle}>Site Management</Text>

                {permissionService.canViewScreen('MaterialFlow') && (
                    <FeatureCard
                        title="Material Flow"
                        subtitle="Track inventory & usage"
                        icon="cube"
                        color="#f59e0b"
                        onPress={() => navigation.navigate('MaterialFlow')}
                        badge={stats.pendingMaterials}
                    />
                )}

                {permissionService.canViewScreen('NakshaViewer') && (
                    <FeatureCard
                        title="Drawings (Naksha)"
                        subtitle="View architectural plans"
                        icon="map"
                        color="#8b5cf6"
                        onPress={() => navigation.navigate('NakshaViewer')}
                        badge={0}
                    />
                )}

                {role === 'engineer' && (
                    <>
                        <Text style={styles.sectionTitle}>Engineering Controls</Text>
                        <FeatureCard
                            title="Workday Lock"
                            subtitle="Lock entries for today"
                            icon="lock-closed"
                            color="#ef4444"
                            onPress={() => Alert.alert('Workday Control', 'Do you want to lock the site workday?', [
                                { text: 'Cancel', style: 'cancel' },
                                { text: 'Lock Now', style: 'destructive', onPress: () => workdayService.lockWorkday() }
                            ])}
                            badge={0}
                        />
                        <FeatureCard
                            title="Productivity Audit"
                            subtitle="Review anomalies & risks"
                            icon="shield-checkmark"
                            color="#0891b2"
                            onPress={() => Alert.alert('Anomalies', 'Found 2 potential idle labor flags in Zone A and C.')}
                            badge={siteStats?.idleLaborRisk || 0}
                        />
                    </>
                )}

                {recentActivity.length > 0 && (
                    <View style={styles.recentSection}>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Recent Activity</Text>
                            <TouchableOpacity onPress={() => navigation.navigate('DPRHistory')}>
                                <Text style={styles.seeAllText}>See All</Text>
                            </TouchableOpacity>
                        </View>
                        {recentActivity.map((item) => (
                            <TouchableOpacity
                                key={item.id}
                                style={styles.activityItem}
                                onPress={() => {
                                    if (item.type === 'DPR') {
                                        navigation.navigate('DPRDetail', { dprId: item.id });
                                    } else if (item.type === 'Attendance') {
                                        navigation.navigate('Attendance');
                                    } else if (item.type === 'Material') {
                                        navigation.navigate('Material');
                                    }
                                }}
                            >
                                <View style={[
                                    styles.activityThumb,
                                    {
                                        backgroundColor: item.type === 'DPR' ? '#eff6ff' : (item.type === 'Attendance' ? '#ecfdf5' : '#fff7ed'),
                                        justifyContent: 'center',
                                        alignItems: 'center'
                                    }
                                ]}>
                                    {item.type === 'DPR' ? (
                                        <Image source={{ uri: item.photo_local_path }} style={styles.activityThumbImage} />
                                    ) : item.type === 'Attendance' ? (
                                        <Ionicons name="people" size={24} color="#10b981" />
                                    ) : (
                                        <Ionicons name="cube" size={24} color="#f59e0b" />
                                    )}
                                </View>
                                <View style={styles.activityContent}>
                                    <View style={styles.activityHeader}>
                                        <Text style={styles.activityType}>
                                            {item.type === 'DPR' ? 'DPR Report' : (item.type === 'Attendance' ? 'Attendance Log' : 'Material Log')}
                                        </Text>
                                        <Text style={styles.activityTime}>
                                            {new Date(item.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </Text>
                                    </View>
                                    <Text style={styles.activityDetail} numberOfLines={1}>
                                        {item.type === 'DPR'
                                            ? (item.notes || 'Progress update')
                                            : item.type === 'Attendance'
                                                ? `Worker: ${item.worker_id.substring(0, 8)}... (${item.event_type})`
                                                : `${item.transaction_type}: ${item.quantity} ${item.unit} of ${item.material_name}`}
                                    </Text>
                                </View>
                                <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />
                            </TouchableOpacity>
                        ))}
                    </View>
                )}
            </ScrollView>
        </View>
    );
};


const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f8fafc',
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 60,
        paddingBottom: 20,
        backgroundColor: '#ffffff',
    },
    headerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    logoContainer: {
        width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: '#eff6ff',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    headerRight: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    headerIconButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#f8fafc',
        justifyContent: 'center',
        alignItems: 'center',
        marginLeft: 8,
    },
    greeting: {
        fontSize: 18,
        fontWeight: '700',
        color: '#0f172a'
    },
    date: {
        fontSize: 12,
        color: '#64748b',
    },
    profileButton: {
        padding: 4
    },
    content: {
        flex: 1,
    },
    scrollContent: {
        padding: 20
    },
    analyticsSection: {
        marginBottom: 24,
    },
    analyticsScroll: {
        marginTop: 8,
    },
    analyticsCard: {
        backgroundColor: '#ffffff',
        padding: 16,
        borderRadius: 16,
        marginRight: 12,
        width: 140,
        borderLeftWidth: 4,
        shadowColor: '#64748b',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
    },
    analyticsLabel: {
        fontSize: 12,
        color: '#64748b',
        marginBottom: 4,
    },
    analyticsValue: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#0f172a',
    },
    analyticsTrend: {
        fontSize: 11,
        fontWeight: '600',
        marginTop: 4,
    },
    analyticsSubtext: {
        fontSize: 11,
        color: '#94a3b8',
        marginTop: 4,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: '#0f172a',
        marginBottom: 16,
        marginTop: 8
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        padding: 16,
        borderRadius: 16,
        marginBottom: 16,
        shadowColor: '#64748b',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2
    },
    iconContainer: {
        width: 56,
        height: 56,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 16
    },
    cardContent: {
        flex: 1
    },
    cardTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#0f172a',
        marginBottom: 4
    },
    cardSubtitle: {
        fontSize: 13,
        color: '#64748b'
    },
    badge: {
        backgroundColor: '#ef4444',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 12,
        marginRight: 8
    },
    badgeText: {
        color: '#ffffff',
        fontSize: 12,
        fontWeight: 'bold'
    },
    spinning: {
        // We can't easily animate without Reanimated or Animated API here, 
        // but we'll use color as the indicator for now.
        opacity: 0.6
    },
    featureRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 16
    },
    historyButton: {
        backgroundColor: '#ffffff',
        padding: 12,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#e2e8f0',
        width: 80,
        height: 88, // Match card height roughly
        elevation: 1
    },
    historyButtonText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#2563eb',
        marginTop: 4
    },
    recentSection: {
        marginTop: 12
    },
    sectionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginBottom: 12
    },
    seeAllText: {
        fontSize: 14,
        color: '#2563eb',
        fontWeight: '600'
    },
    activityItem: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff',
        padding: 12,
        borderRadius: 12,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#f1f5f9'
    },
    activityThumb: {
        width: 48,
        height: 48,
        borderRadius: 8,
        marginRight: 12,
        overflow: 'hidden'
    },
    activityThumbImage: {
        width: 48,
        height: 48
    },
    activityContent: {
        flex: 1
    },
    activityHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 2
    },
    activityType: {
        fontSize: 14,
        fontWeight: '600',
        color: '#0f172a'
    },
    activityTime: {
        fontSize: 12,
        color: '#64748b'
    },
    activityDetail: {
        fontSize: 13,
        color: '#64748b'
    },
    billingSection: {
        marginBottom: 24,
    },
    billingCard: {
        backgroundColor: '#ffffff',
        padding: 20,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#e2e8f0',
    },
    billingRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    billingLabel: {
        fontSize: 14,
        color: '#64748b',
    },
    billingValue: {
        fontSize: 14,
        fontWeight: '600',
        color: '#0f172a',
    },
    billingTotalRow: {
        marginTop: 8,
        paddingTop: 16,
        borderTopWidth: 1,
        borderTopColor: '#f1f5f9',
        borderStyle: 'dashed',
    },
    billingTotalLabel: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#0f172a',
    },
    billingTotalValue: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#2563eb',
    },
    billingAlert: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f0f9ff',
        padding: 12,
        borderRadius: 8,
        marginTop: 16,
        gap: 8,
    },
    billingAlertText: {
        fontSize: 12,
        color: '#0369a1',
        fontWeight: '500',
    },
    sitesSection: {
        marginBottom: 24,
    },
    sitesScroll: {
        marginTop: 8,
    },
    siteProgressCard: {
        backgroundColor: '#ffffff',
        padding: 16,
        borderRadius: 20,
        marginRight: 16,
        width: 240,
        shadowColor: '#64748b',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 12,
        elevation: 3,
        borderWidth: 1,
        borderColor: '#f1f5f9'
    },
    siteHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4
    },
    siteName: {
        fontSize: 16,
        fontWeight: '700',
        color: '#0f172a'
    },
    siteLocation: {
        fontSize: 12,
        color: '#64748b',
        marginBottom: 16
    },
    statusBadge: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 6
    },
    statusText: {
        fontSize: 10,
        fontWeight: '600',
        textTransform: 'uppercase'
    },
    progressContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 4
    },
    progressBarBg: {
        flex: 1,
        height: 8,
        backgroundColor: '#f1f5f9',
        borderRadius: 4,
        overflow: 'hidden'
    },
    progressBarFill: {
        height: '100%',
        borderRadius: 4
    },
    progressValue: {
        fontSize: 14,
        fontWeight: '700',
        color: '#0f172a',
        width: 35
    },
    progressLabel: {
        fontSize: 11,
        color: '#94a3b8',
        fontWeight: '500'
    }
});
