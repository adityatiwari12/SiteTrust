/**
 * Attendance Screen
 * Photo-based check-in/check-out for workers
 * Used by Thekedaar and Engineer roles
 */

import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Image,
    ScrollView,
    Alert,
    ActivityIndicator
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { IconButton } from '../components/IconButton';
import { attendanceService } from '../services/attendance-service';
import { sqliteService } from '../database/sqlite-service';
import { authService } from '../services/auth-service';
import type { User, WorkZone, Task, AttendanceEventType } from '../types/models';
import * as Location from 'expo-location';
import { workdayService } from '../services/workday-service';

export const AttendanceScreen: React.FC = () => {
    const { t } = useTranslation();
    const [permission, requestPermission] = useCameraPermissions();
    const [showCamera, setShowCamera] = useState(false);
    const [eventType, setEventType] = useState<AttendanceEventType>('check_in');
    const [selectedWorkers, setSelectedWorkers] = useState<string[]>([]);
    const [selectedZone, setSelectedZone] = useState<string | null>(null);
    const [selectedTask, setSelectedTask] = useState<string | null>(null);
    const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
    const [workers, setWorkers] = useState<User[]>([]);
    const [workZones, setWorkZones] = useState<WorkZone[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState<'type' | 'worker' | 'photo' | 'zone' | 'task' | 'confirm'>('type');
    const [location, setLocation] = useState<any>(null);

    const cameraRef = React.useRef<CameraView>(null);

    useEffect(() => {
        loadData();
    }, []);

    // Check permission safely
    const hasPermission = permission?.granted;

    const loadData = async () => {
        const workerList = await sqliteService.getActiveUsers('labour');
        const zones = await sqliteService.getActiveWorkZones();
        const taskList = await sqliteService.getActiveTasks();
        setWorkers(workerList);
        setWorkZones(zones);
        setTasks(taskList);
    };

    const handleTakePhoto = async () => {
        if (!cameraRef.current) return;

        try {
            const photo = await cameraRef.current.takePictureAsync({
                quality: 0.7
            });

            if (photo) {
                const localPath = await attendanceService.copyPhotoToAppDirectory(photo.uri);
                setCapturedPhoto(localPath);
                setShowCamera(false);
                setStep('zone');
            }
        } catch (error) {
            console.error('Error taking photo:', error);
            Alert.alert('Camera Error', error instanceof Error ? error.message : 'Failed to capture photo');
        }
    };

    const handleSave = async () => {
        if (selectedWorkers.length === 0 || !capturedPhoto || !selectedZone || !selectedTask) {
            Alert.alert(t('common.error'), 'Please complete all steps');
            return;
        }

        const validation = await workdayService.validateEntryAllowed();
        if (!validation.allowed) {
            Alert.alert('Restricted', validation.error);
            return;
        }

        setLoading(true);

        try {
            const loc = await Location.getCurrentPositionAsync({});
            setLocation(loc);

            const currentUser = authService.getCurrentUser();
            const role = authService.getRole();

            const promises = selectedWorkers.map(workerId =>
                attendanceService.logAttendance(
                    {
                        worker_id: workerId,
                        event_type: eventType,
                        photo_local_path: capturedPhoto,
                        work_zone_id: selectedZone,
                        task_id: selectedTask,
                        latitude: loc.coords.latitude,
                        longitude: loc.coords.longitude,
                        is_late_entry: validation.isLate ? 1 : 0
                    },
                    currentUser?.user_id || 'unknown',
                    role
                )
            );

            const results = await Promise.all(promises);
            const allSuccess = results.every(r => r.success);

            setLoading(false);

            if (allSuccess) {
                Alert.alert(t('common.success'), `${selectedWorkers.length} attendance logs saved`, [
                    {
                        text: t('common.ok'),
                        onPress: resetForm
                    }
                ]);
            } else {
                Alert.alert(t('common.error'), 'Some logs failed to save');
            }
        } catch (error) {
            setLoading(false);
            Alert.alert('Error', 'Failed to get location or save data');
        }
    };

    const toggleWorker = (id: string) => {
        setSelectedWorkers(prev =>
            prev.includes(id) ? prev.filter(w => w !== id) : [...prev, id]
        );
    };

    const resetForm = () => {
        setSelectedWorkers([]);
        setCapturedPhoto(null);
        setSelectedZone(null);
        setSelectedTask(null);
        setStep('type');
        setLocation(null);
    };

    if (!permission) {
        return (
            <View style={styles.container}>
                <ActivityIndicator size="large" color="#2563eb" />
            </View>
        );
    }

    if (!permission.granted) {
        return (
            <View style={styles.container}>
                <Ionicons name="videocam-off" size={64} color="#9ca3af" />
                <Text style={styles.permissionText}>Camera permission required</Text>
                <TouchableOpacity onPress={requestPermission} style={styles.photoButton}>
                    <Text style={styles.photoButtonText}>Grant Permission</Text>
                </TouchableOpacity>
            </View>
        );
    }

    if (showCamera) {
        return (
            <View style={styles.cameraContainer}>
                <CameraView
                    ref={cameraRef}
                    style={styles.camera}
                    facing="front"
                />
                <View style={styles.cameraControls}>
                    <TouchableOpacity
                        style={styles.cancelButton}
                        onPress={() => setShowCamera(false)}
                    >
                        <Ionicons name="close" size={32} color="#ffffff" />
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.captureButton}
                        onPress={handleTakePhoto}
                    >
                        <View style={styles.captureButtonInner} />
                    </TouchableOpacity>
                    <View style={styles.placeholder} />
                </View>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <Text style={styles.title}>{t('attendance.title')}</Text>
                <Ionicons name="people" size={24} color="#2563eb" />
            </View>

            <ScrollView style={styles.content}>
                {/* Step 1: Event Type */}
                {step === 'type' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Select Action</Text>
                        <View style={styles.typeButtons}>
                            <TouchableOpacity
                                style={[
                                    styles.typeButton,
                                    eventType === 'check_in' && styles.typeButtonActive
                                ]}
                                onPress={() => {
                                    setEventType('check_in');
                                    setStep('worker');
                                }}
                            >
                                <Ionicons
                                    name="log-in"
                                    size={48}
                                    color={eventType === 'check_in' ? '#ffffff' : '#10b981'}
                                />
                                <Text
                                    style={[
                                        styles.typeButtonText,
                                        eventType === 'check_in' && styles.typeButtonTextActive
                                    ]}
                                >
                                    {t('attendance.check_in')}
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[
                                    styles.typeButton,
                                    eventType === 'check_out' && styles.typeButtonActive
                                ]}
                                onPress={() => {
                                    setEventType('check_out');
                                    setStep('worker');
                                }}
                            >
                                <Ionicons
                                    name="log-out"
                                    size={48}
                                    color={eventType === 'check_out' ? '#ffffff' : '#ef4444'}
                                />
                                <Text
                                    style={[
                                        styles.typeButtonText,
                                        eventType === 'check_out' && styles.typeButtonTextActive
                                    ]}
                                >
                                    {t('attendance.check_out')}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {/* Step 2: Worker Selection */}
                {step === 'worker' && (
                    <View style={styles.section}>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>{t('attendance.select_worker')}</Text>
                            <Text style={styles.countText}>{selectedWorkers.length} selected</Text>
                        </View>
                        <ScrollView style={styles.workerList}>
                            {workers.map(worker => (
                                <TouchableOpacity
                                    key={worker.id}
                                    style={[
                                        styles.workerCard,
                                        selectedWorkers.includes(worker.id) && styles.workerCardSelected
                                    ]}
                                    onPress={() => toggleWorker(worker.id)}
                                >
                                    {worker.photo_url ? (
                                        <Image
                                            source={{ uri: worker.photo_url }}
                                            style={styles.workerPhoto}
                                        />
                                    ) : (
                                        <View style={styles.workerPhotoPlaceholder}>
                                            <Ionicons name="person" size={32} color="#9ca3af" />
                                        </View>
                                    )}
                                    <View style={styles.workerInfo}>
                                        <Text style={styles.workerName}>{worker.name}</Text>
                                        <Text style={styles.workerId}>ID: {worker.id.slice(0, 8)}</Text>
                                    </View>
                                    <View style={[
                                        styles.checkbox,
                                        selectedWorkers.includes(worker.id) && styles.checkboxActive
                                    ]}>
                                        {selectedWorkers.includes(worker.id) && (
                                            <Ionicons name="checkmark" size={16} color="#ffffff" />
                                        )}
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <TouchableOpacity
                            style={[styles.nextButton, selectedWorkers.length === 0 && styles.buttonDisabled]}
                            onPress={() => selectedWorkers.length > 0 && setStep('photo')}
                            disabled={selectedWorkers.length === 0}
                        >
                            <Text style={styles.nextButtonText}>Next: Capture Photo</Text>
                            <Ionicons name="arrow-forward" size={20} color="#ffffff" />
                        </TouchableOpacity>
                    </View>
                )}

                {/* Step 3: Photo Capture */}
                {step === 'photo' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('attendance.capture_photo')}</Text>
                        <TouchableOpacity
                            style={styles.photoButton}
                            onPress={() => setShowCamera(true)}
                        >
                            <Ionicons name="camera" size={64} color="#2563eb" />
                            <Text style={styles.photoButtonText}>{t('attendance.capture_photo')}</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* Step 4: Work Zone */}
                {step === 'zone' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('dpr.select_zone')}</Text>
                        <View style={styles.iconGrid}>
                            {workZones.map(zone => (
                                <IconButton
                                    key={zone.id}
                                    icon="location"
                                    label={zone.name_hi || zone.name}
                                    onPress={() => {
                                        setSelectedZone(zone.id);
                                        setStep('task');
                                    }}
                                    selected={selectedZone === zone.id}
                                    color={zone.color || '#2563eb'}
                                    size="large"
                                />
                            ))}
                        </View>
                    </View>
                )}

                {/* Step 5: Task */}
                {step === 'task' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('dpr.select_task')}</Text>
                        <View style={styles.iconGrid}>
                            {tasks.map(task => (
                                <IconButton
                                    key={task.id}
                                    icon="hammer"
                                    label={task.name_hi || task.name}
                                    onPress={() => {
                                        setSelectedTask(task.id);
                                        setStep('confirm');
                                    }}
                                    selected={selectedTask === task.id}
                                    color={task.color || '#2563eb'}
                                    size="large"
                                />
                            ))}
                        </View>
                    </View>
                )}

                {/* Step 6: Confirm */}
                {step === 'confirm' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('common.confirm')}</Text>
                        {capturedPhoto && (
                            <Image source={{ uri: capturedPhoto }} style={styles.previewImage} />
                        )}
                        <View style={styles.summary}>
                            <Text style={styles.summaryLabel}>
                                {eventType === 'check_in' ? t('attendance.check_in') : t('attendance.check_out')}
                            </Text>
                            <Text style={styles.summaryText}>
                                {selectedWorkers.length} Workers
                            </Text>
                            <Text style={styles.summaryText}>
                                {workZones.find(z => z.id === selectedZone)?.name_hi || workZones.find(z => z.id === selectedZone)?.name}
                            </Text>
                        </View>
                    </View>
                )}
            </ScrollView>

            {/* Footer */}
            {step !== 'type' && (
                <View style={styles.footer}>
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => {
                            const steps = ['type', 'worker', 'photo', 'zone', 'task', 'confirm'];
                            const currentIdx = steps.indexOf(step);
                            if (currentIdx > 0) {
                                setStep(steps[currentIdx - 1] as any);
                            }
                        }}
                    >
                        <Ionicons name="arrow-back" size={24} color="#ffffff" />
                        <Text style={styles.buttonText}>{t('common.back')}</Text>
                    </TouchableOpacity>

                    {step === 'confirm' && (
                        <TouchableOpacity
                            style={[styles.saveButton, loading && styles.buttonDisabled]}
                            onPress={handleSave}
                            disabled={loading}
                        >
                            {loading ? (
                                <ActivityIndicator color="#ffffff" />
                            ) : (
                                <>
                                    <Ionicons name="checkmark" size={24} color="#ffffff" />
                                    <Text style={styles.buttonText}>{t('common.save')}</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    )}
                </View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#ffffff'
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 60,
        paddingBottom: 20,
        backgroundColor: '#ffffff',
        borderBottomWidth: 1,
        borderBottomColor: '#f1f5f9'
    },
    title: {
        fontSize: 22,
        fontWeight: '700',
        color: '#0f172a'
    },
    content: {
        flex: 1
    },
    section: {
        padding: 16
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: '#374151',
        marginBottom: 16
    },
    typeButtons: {
        flexDirection: 'row',
        gap: 16
    },
    typeButton: {
        flex: 1,
        backgroundColor: '#f9fafb',
        borderRadius: 12,
        padding: 24,
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#e5e7eb'
    },
    typeButtonActive: {
        backgroundColor: '#10b981',
        borderColor: '#10b981'
    },
    typeButtonText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#374151',
        marginTop: 8
    },
    typeButtonTextActive: {
        color: '#ffffff'
    },
    workerList: {
        maxHeight: 400
    },
    workerCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        backgroundColor: '#f9fafb',
        borderRadius: 8,
        marginBottom: 8,
        borderWidth: 2,
        borderColor: 'transparent'
    },
    workerCardSelected: {
        borderColor: '#2563eb',
        backgroundColor: '#eff6ff'
    },
    workerPhoto: {
        width: 48,
        height: 48,
        borderRadius: 24,
        marginRight: 12
    },
    workerPhotoPlaceholder: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: '#e5e7eb',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12
    },
    workerName: {
        fontSize: 16,
        fontWeight: '600',
        color: '#374151'
    },
    photoButton: {
        backgroundColor: '#eff6ff',
        borderRadius: 12,
        padding: 32,
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#2563eb',
        borderStyle: 'dashed'
    },
    photoButtonText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#2563eb',
        marginTop: 8
    },
    iconGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8
    },
    previewImage: {
        width: '100%',
        height: 300,
        borderRadius: 12,
        marginBottom: 16
    },
    summary: {
        backgroundColor: '#f9fafb',
        padding: 16,
        borderRadius: 8
    },
    workerId: {
        fontSize: 12,
        color: '#6b7280',
        marginTop: 2
    },
    workerInfo: {
        flex: 1
    },
    checkbox: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: '#d1d5db',
        justifyContent: 'center',
        alignItems: 'center'
    },
    checkboxActive: {
        backgroundColor: '#2563eb',
        borderColor: '#2563eb'
    },
    sectionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16
    },
    countText: {
        fontSize: 14,
        color: '#2563eb',
        fontWeight: '600'
    },
    nextButton: {
        backgroundColor: '#2563eb',
        flexDirection: 'row',
        padding: 16,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 16,
        gap: 8
    },
    nextButtonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '600'
    },
    summaryLabel: {
        fontSize: 14,
        color: '#6b7280',
        marginBottom: 8
    },
    summaryText: {
        fontSize: 16,
        color: '#374151',
        marginBottom: 8,
        fontWeight: '600'
    },
    footer: {
        flexDirection: 'row',
        padding: 16,
        gap: 12,
        borderTopWidth: 1,
        borderTopColor: '#e5e7eb'
    },
    backButton: {
        flex: 1,
        flexDirection: 'row',
        backgroundColor: '#6b7280',
        padding: 16,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8
    },
    saveButton: {
        flex: 1,
        flexDirection: 'row',
        backgroundColor: '#10b981',
        padding: 16,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8
    },
    buttonDisabled: {
        opacity: 0.5
    },
    buttonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '600'
    },
    cameraContainer: {
        flex: 1
    },
    camera: {
        flex: 1
    },
    cameraControls: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 32,
        backgroundColor: 'rgba(0,0,0,0.5)'
    },
    cancelButton: {
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: 'rgba(255,255,255,0.3)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    captureButton: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: '#ffffff',
        justifyContent: 'center',
        alignItems: 'center'
    },
    captureButtonInner: {
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: '#2563eb'
    },
    placeholder: {
        width: 60
    },
    permissionText: {
        fontSize: 16,
        color: '#6b7280',
        marginTop: 16,
        textAlign: 'center'
    }
});
