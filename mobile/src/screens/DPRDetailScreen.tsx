import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Image,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    Dimensions
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { sqliteService } from '../database/sqlite-service';
import type { DPREntry, MediaFile, WorkZone, Task } from '../types/models';

const { width } = Dimensions.get('window');

export const DPRDetailScreen: React.FC = () => {
    const { t } = useTranslation();
    const route = useRoute<any>();
    const navigation = useNavigation();
    const { dprId } = route.params;

    const [dpr, setDpr] = useState<DPREntry | null>(null);
    const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
    const [zone, setZone] = useState<WorkZone | null>(null);
    const [task, setTask] = useState<Task | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadData();
    }, [dprId]);

    const loadData = async () => {
        setLoading(true);
        try {
            const entry = await sqliteService.getRecord('dpr_entries', dprId);
            if (entry) {
                setDpr(entry);
                const [media, zones, tasks] = await Promise.all([
                    sqliteService.getMediaFilesForRecord('dpr_entries', dprId),
                    sqliteService.getActiveWorkZones(),
                    sqliteService.getActiveTasks()
                ]);
                setMediaFiles(media);
                setZone(zones.find(z => z.id === entry.work_zone_id) || null);
                setTask(tasks.find(t => t.id === entry.task_id) || null);
            }
        } catch (error) {
            console.error('Error loading DPR details:', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#2563eb" />
            </View>
        );
    }

    if (!dpr) {
        return (
            <View style={styles.centerContainer}>
                <Text>Report not found</Text>
            </View>
        );
    }

    return (
        <ScrollView style={styles.container}>
            {/* Photo Carousel/Grid */}
            <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                style={styles.photoCarousel}
            >
                {mediaFiles.length > 0 ? (
                    mediaFiles.map((file, index) => (
                        <Image
                            key={file.id}
                            source={{ uri: file.local_path }}
                            style={styles.carouselImage}
                        />
                    ))
                ) : (
                    <Image source={{ uri: dpr.photo_local_path }} style={styles.carouselImage} />
                )}
            </ScrollView>

            <View style={styles.content}>
                <View style={styles.header}>
                    <View>
                        <Text style={styles.dateText}>
                            {new Date(dpr.captured_at).toLocaleString('hi-IN')}
                        </Text>
                        <Text style={styles.zoneTitle}>{zone?.name_hi || zone?.name}</Text>
                        <Text style={styles.taskTitle}>{task?.name_hi || task?.name}</Text>
                    </View>
                    <View style={styles.statusBadge}>
                        <Ionicons
                            name={dpr.synced === 1 ? "cloud-done" : "cloud-upload"}
                            size={20}
                            color={dpr.synced === 1 ? "#10b981" : "#64748b"}
                        />
                        <Text style={[styles.statusText, { color: dpr.synced === 1 ? "#10b981" : "#64748b" }]}>
                            {dpr.synced === 1 ? "Synced" : "Pending Sync"}
                        </Text>
                    </View>
                </View>

                {dpr.notes && (
                    <View style={styles.section}>
                        <Text style={styles.sectionLabel}>Notes / Description</Text>
                        <View style={styles.notesContainer}>
                            <Text style={styles.notesText}>{dpr.notes}</Text>
                        </View>
                    </View>
                )}

                <View style={styles.section}>
                    <Text style={styles.sectionLabel}>Metadata</Text>
                    <View style={styles.metadataRow}>
                        <Ionicons name="person-outline" size={18} color="#64748b" />
                        <Text style={styles.metadataText}>Captured by: {dpr.captured_by_role}</Text>
                    </View>
                    {dpr.latitude && (
                        <View style={styles.metadataRow}>
                            <Ionicons name="location-outline" size={18} color="#64748b" />
                            <Text style={styles.metadataText}>
                                {dpr.latitude.toFixed(6)}, {dpr.longitude?.toFixed(6)}
                            </Text>
                        </View>
                    )}
                    <View style={styles.metadataRow}>
                        <Ionicons name="phone-portrait-outline" size={18} color="#64748b" />
                        <Text style={styles.metadataText}>Device ID: {dpr.device_id.substring(0, 12)}...</Text>
                    </View>
                </View>
            </View>
        </ScrollView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#ffffff'
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center'
    },
    photoCarousel: {
        height: 300,
        backgroundColor: '#f1f5f9'
    },
    carouselImage: {
        width: width,
        height: 300,
        resizeMode: 'cover'
    },
    content: {
        padding: 20
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9',
        paddingBottom: 20,
        marginBottom: 20
    },
    dateText: {
        fontSize: 14,
        color: '#64748b',
        marginBottom: 4
    },
    zoneTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#0f172a'
    },
    taskTitle: {
        fontSize: 18,
        color: '#475569',
        marginTop: 2
    },
    statusBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#f8fafc',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        gap: 6
    },
    statusText: {
        fontSize: 12,
        fontWeight: '600'
    },
    section: {
        marginBottom: 24
    },
    sectionLabel: {
        fontSize: 14,
        fontWeight: '600',
        color: '#64748b',
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        marginBottom: 12
    },
    notesContainer: {
        backgroundColor: '#f8fafc',
        padding: 16,
        borderRadius: 12,
        borderLeftWidth: 4,
        borderLeftColor: '#2563eb'
    },
    notesText: {
        fontSize: 16,
        color: '#334155',
        lineHeight: 24
    },
    metadataRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 12
    },
    metadataText: {
        fontSize: 15,
        color: '#64748b'
    }
});
