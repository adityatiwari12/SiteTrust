import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    Image,
    TouchableOpacity,
    ActivityIndicator
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { dprService } from '../services/dpr-service';
import { sqliteService } from '../database/sqlite-service';
import type { DPREntry, WorkZone, Task } from '../types/models';

export const DPRHistoryScreen: React.FC = () => {
    const { t } = useTranslation();
    const navigation = useNavigation<any>();
    const [dprs, setDprs] = useState<DPREntry[]>([]);
    const [workZones, setWorkZones] = useState<WorkZone[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setLoading(true);
        try {
            const [history, zones, allTasks] = await Promise.all([
                dprService.getRecentDPRs(50),
                sqliteService.getActiveWorkZones(),
                sqliteService.getActiveTasks()
            ]);
            setDprs(history);
            setWorkZones(zones);
            setTasks(allTasks);
        } catch (error) {
            console.error('Error loading history:', error);
        } finally {
            setLoading(false);
        }
    };

    const formatDate = (timestamp: number) => {
        const date = new Date(timestamp);
        return date.toLocaleDateString('hi-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const renderItem = ({ item }: { item: DPREntry }) => {
        const zone = workZones.find(z => z.id === item.work_zone_id);
        const task = tasks.find(t => t.id === item.task_id);

        return (
            <TouchableOpacity
                style={styles.card}
                onPress={() => navigation.navigate('DPRDetail', { dprId: item.id })}
            >
                <Image source={{ uri: item.photo_local_path }} style={styles.thumbnail} />
                <View style={styles.cardContent}>
                    <View style={styles.cardHeader}>
                        <Text style={styles.dateText}>{formatDate(item.captured_at)}</Text>
                        {item.synced === 1 && (
                            <Ionicons name="cloud-done" size={16} color="#10b981" />
                        )}
                    </View>
                    <Text style={styles.zoneText}>{zone?.name_hi || zone?.name}</Text>
                    <Text style={styles.taskText}>{task?.name_hi || task?.name}</Text>
                    {item.notes && (
                        <Text style={styles.notesText} numberOfLines={2}>{item.notes}</Text>
                    )}
                </View>
            </TouchableOpacity>
        );
    };

    if (loading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#2563eb" />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.title}>{t('dpr.history_title') || 'DPR History'}</Text>
                <TouchableOpacity onPress={loadData}>
                    <Ionicons name="refresh" size={24} color="#2563eb" />
                </TouchableOpacity>
            </View>

            <FlatList
                data={dprs}
                renderItem={renderItem}
                keyExtractor={item => item.id}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={
                    <View style={styles.emptyState}>
                        <Ionicons name="document-text-outline" size={64} color="#9ca3af" />
                        <Text style={styles.emptyText}>No reports found</Text>
                    </View>
                }
            />

            {/* Floating Action Button */}
            <TouchableOpacity
                style={styles.fab}
                onPress={() => navigation.navigate('DPRCapture')}
            >
                <Ionicons name="add" size={32} color="#ffffff" />
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f8fafc'
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb'
    },
    title: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#111827'
    },
    listContent: {
        padding: 16
    },
    card: {
        flexDirection: 'row',
        backgroundColor: '#ffffff',
        borderRadius: 12,
        padding: 12,
        marginBottom: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
        elevation: 2
    },
    thumbnail: {
        width: 80,
        height: 80,
        borderRadius: 8
    },
    cardContent: {
        flex: 1,
        marginLeft: 12
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4
    },
    dateText: {
        fontSize: 12,
        color: '#64748b'
    },
    zoneText: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#1e293b'
    },
    taskText: {
        fontSize: 14,
        color: '#475569',
        marginBottom: 4
    },
    notesText: {
        fontSize: 13,
        color: '#64748b',
        fontStyle: 'italic'
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center'
    },
    emptyState: {
        alignItems: 'center',
        marginTop: 100
    },
    emptyText: {
        fontSize: 16,
        color: '#64748b',
        marginTop: 16
    },
    fab: {
        position: 'absolute',
        bottom: 24,
        right: 24,
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: '#2563eb',
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 6
    }
});
