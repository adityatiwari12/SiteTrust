/**
 * DPR Capture Screen
 * Photo-first interface for daily progress reporting
 * Designed for labour users with minimal text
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
    ActivityIndicator,
    TextInput
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { IconButton } from '../components/IconButton';
import { dprService } from '../services/dpr-service';
import { sqliteService } from '../database/sqlite-service';
import { authService } from '../services/auth-service';
import { workdayService } from '../services/workday-service';
import type { WorkZone, Task, NakshaFile } from '../types/models';

export const DPRCaptureScreen: React.FC = () => {
    const { t } = useTranslation();
    const [permission, requestPermission] = useCameraPermissions();
    const [showCamera, setShowCamera] = useState(false);
    const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
    const [notes, setNotes] = useState('');
    const [selectedZone, setSelectedZone] = useState<string | null>(null);
    const [selectedTask, setSelectedTask] = useState<string | null>(null);
    const [selectedNakshaId, setSelectedNakshaId] = useState<string | null>(null);
    const [workZones, setWorkZones] = useState<WorkZone[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [nakshaFiles, setNakshaFiles] = useState<NakshaFile[]>([]);
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState<'photo' | 'zone' | 'task' | 'naksha' | 'confirm'>('photo');

    const cameraRef = React.useRef<CameraView>(null);

    useEffect(() => {
        loadData();
    }, []);

    // Helper to check permission safely
    const hasPermission = permission?.granted;

    const loadData = async () => {
        const zones = await sqliteService.getActiveWorkZones();
        const taskList = await sqliteService.getActiveTasks();
        const nakshas = await sqliteService.getNakshaFiles();
        setWorkZones(zones);
        setTasks(taskList);
        setNakshaFiles(nakshas);
    };

    const handleTakePhoto = async () => {
        if (!cameraRef.current) return;

        try {
            const photo = await cameraRef.current.takePictureAsync({
                quality: 0.7
            });

            if (photo) {
                // Copy photo to app directory
                const localPath = await dprService.copyPhotoToAppDirectory(photo.uri);
                setCapturedPhotos(prev => [...prev, localPath]);
                setShowCamera(false);
                // After first photo, we stay on photo step to allow more, or move to zone
                // But the user requested "store the picture taken and also allow option to upload multiple"
                // Let's stay on photo step if they want more, but provide a "Next" button.
            }
        } catch (error) {
            console.error('Error taking photo:', error);
            Alert.alert('Camera Error', error instanceof Error ? error.message : 'Failed to capture photo');
        }
    };

    const handleSave = async () => {
        if (capturedPhotos.length === 0 || !selectedZone || !selectedTask) {
            Alert.alert(t('common.error'), 'Please complete all steps');
            return;
        }

        const validation = await workdayService.validateEntryAllowed();
        if (!validation.allowed) {
            Alert.alert('Restricted', validation.error);
            return;
        }

        setLoading(true);

        const result = await dprService.createDPR(
            {
                photo_local_paths: capturedPhotos,
                work_zone_id: selectedZone,
                task_id: selectedTask,
                notes: notes,
                drawing_link_id: selectedNakshaId || undefined,
                is_late_entry: validation.isLate ? 1 : 0
            },
            authService.getRole()
        );

        setLoading(false);

        if (result.success) {
            Alert.alert(t('common.success'), t('dpr.saved'), [
                {
                    text: t('common.ok'),
                    onPress: resetForm
                }
            ]);
        } else {
            Alert.alert(t('common.error'), result.error || t('errors.save_failed'));
        }
    };

    const resetForm = () => {
        setCapturedPhotos([]);
        setNotes('');
        setSelectedZone(null);
        setSelectedTask(null);
        setSelectedNakshaId(null);
        setStep('photo');
    };

    if (!permission) {
        // Permissions are still loading
        return (
            <View style={styles.container}>
                <ActivityIndicator size="large" color="#2563eb" />
            </View>
        );
    }

    if (!permission.granted) {
        return (
            <View style={styles.container}>
                <Ionicons name="alert-circle-outline" size={64} color="#9ca3af" />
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
                    facing="back"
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
                <Text style={styles.title}>{t('dpr.title')}</Text>
                <View style={styles.stepIndicator}>
                    {['photo', 'zone', 'task', 'naksha', 'confirm'].map((s, idx) => (
                        <View
                            key={idx}
                            style={[
                                styles.stepDot,
                                step === s && styles.stepDotActive
                            ]}
                        />
                    ))}
                </View>
            </View>

            <ScrollView style={styles.content}>
                {/* Step 1: Photo */}
                {step === 'photo' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('dpr.capture_photo')}</Text>

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoList}>
                            <TouchableOpacity
                                style={styles.addPhotoButton}
                                onPress={() => setShowCamera(true)}
                            >
                                <Ionicons name="camera" size={40} color="#2563eb" />
                                <Text style={styles.addPhotoText}>{t('dpr.capture_photo')}</Text>
                            </TouchableOpacity>

                            {capturedPhotos.map((uri, index) => (
                                <View key={index} style={styles.photoWrapper}>
                                    <Image source={{ uri }} style={styles.thumbnailLarge} />
                                    <TouchableOpacity
                                        style={styles.removePhoto}
                                        onPress={() => setCapturedPhotos(prev => prev.filter((_, i) => i !== index))}
                                    >
                                        <Ionicons name="close-circle" size={24} color="#ef4444" />
                                    </TouchableOpacity>
                                </View>
                            ))}
                        </ScrollView>

                        {capturedPhotos.length > 0 && (
                            <TouchableOpacity
                                style={styles.nextButton}
                                onPress={() => setStep('zone')}
                            >
                                <Text style={styles.buttonText}>{t('common.next')}</Text>
                                <Ionicons name="arrow-forward" size={20} color="#ffffff" />
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                {/* Step 2: Work Zone Selection */}
                {step === 'zone' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('dpr.select_zone')}</Text>
                        {capturedPhotos.length > 0 && (
                            <Image source={{ uri: capturedPhotos[0] }} style={styles.thumbnail} />
                        )}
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

                {/* Step 3: Task Selection */}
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
                                        setStep('naksha');
                                    }}
                                    selected={selectedTask === task.id}
                                    color={task.color || '#2563eb'}
                                    size="large"
                                />
                            ))}
                        </View>
                    </View>
                )}

                {/* Step 4: Naksha Linkage (Optional) */}
                {step === 'naksha' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Link to Drawing (Naksha)</Text>
                        <ScrollView style={styles.nakshaList}>
                            {nakshaFiles.map(file => (
                                <TouchableOpacity
                                    key={file.id}
                                    style={[
                                        styles.nakshaCard,
                                        selectedNakshaId === file.id && styles.nakshaCardSelected
                                    ]}
                                    onPress={() => {
                                        setSelectedNakshaId(file.id);
                                        setStep('confirm');
                                    }}
                                >
                                    <Ionicons name="document-text" size={32} color="#2563eb" />
                                    <View style={styles.nakshaInfo}>
                                        <Text style={styles.nakshaTitle}>{file.title}</Text>
                                        <Text style={styles.nakshaMeta}>{file.file_type.toUpperCase()} • {((file.file_size || 0) / 1024).toFixed(1)} KB</Text>
                                    </View>
                                    {selectedNakshaId === file.id && (
                                        <Ionicons name="checkmark-circle" size={24} color="#2563eb" />
                                    )}
                                </TouchableOpacity>
                            ))}
                            {nakshaFiles.length === 0 && (
                                <Text style={styles.emptyText}>No drawings available</Text>
                            )}
                        </ScrollView>
                        <TouchableOpacity
                            style={styles.skipButton}
                            onPress={() => {
                                setSelectedNakshaId(null);
                                setStep('confirm');
                            }}
                        >
                            <Text style={styles.skipButtonText}>Skip Drawing Linkage</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* Step 4: Confirm */}
                {step === 'confirm' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('common.confirm')}</Text>

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewScroll}>
                            {capturedPhotos.map((uri, index) => (
                                <Image key={index} source={{ uri }} style={styles.previewImageSmall} />
                            ))}
                        </ScrollView>

                        <View style={styles.summary}>
                            <View style={styles.summaryItem}>
                                <Text style={styles.summaryLabel}>{t('dpr.select_zone')}:</Text>
                                <Text style={styles.summaryValue}>
                                    {workZones.find(z => z.id === selectedZone)?.name_hi || workZones.find(z => z.id === selectedZone)?.name}
                                </Text>
                            </View>
                            <View style={styles.summaryItem}>
                                <Text style={styles.summaryLabel}>{t('dpr.select_task')}:</Text>
                                <Text style={styles.summaryValue}>
                                    {tasks.find(t => t.id === selectedTask)?.name_hi || tasks.find(t => t.id === selectedTask)?.name}
                                </Text>
                            </View>
                            {selectedNakshaId && (
                                <View style={styles.summaryItem}>
                                    <Text style={styles.summaryLabel}>Drawing:</Text>
                                    <Text style={styles.summaryValue}>
                                        {nakshaFiles.find(n => n.id === selectedNakshaId)?.title}
                                    </Text>
                                </View>
                            )}
                        </View>

                        <Text style={styles.label}>{t('dpr.add_notes')}</Text>
                        <TextInput
                            style={styles.notesInput}
                            value={notes}
                            onChangeText={setNotes}
                            placeholder={t('dpr.add_notes')}
                            multiline
                            numberOfLines={4}
                            textAlignVertical="top"
                        />
                    </View>
                )}
            </ScrollView>

            {/* Footer Actions */}
            <View style={styles.footer}>
                {step !== 'photo' && (
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => {
                            const steps = ['photo', 'zone', 'task', 'naksha', 'confirm'];
                            const currentIdx = steps.indexOf(step);
                            if (currentIdx > 0) {
                                setStep(steps[currentIdx - 1] as any);
                            }
                        }}
                    >
                        <Ionicons name="arrow-back" size={24} color="#ffffff" />
                        <Text style={styles.buttonText}>{t('common.back')}</Text>
                    </TouchableOpacity>
                )}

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
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#ffffff'
    },
    header: {
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb'
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        color: '#111827',
        marginBottom: 12
    },
    stepIndicator: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 8
    },
    stepDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#d1d5db'
    },
    stepDotActive: {
        backgroundColor: '#2563eb',
        width: 24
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
    photoList: {
        flexDirection: 'row',
        marginBottom: 24
    },
    photoWrapper: {
        marginRight: 12,
        position: 'relative'
    },
    thumbnailLarge: {
        width: 150,
        height: 200,
        borderRadius: 12
    },
    removePhoto: {
        position: 'absolute',
        top: -10,
        right: -10,
        backgroundColor: '#ffffff',
        borderRadius: 12
    },
    addPhotoButton: {
        width: 150,
        height: 200,
        backgroundColor: '#eff6ff',
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 2,
        borderColor: '#2563eb',
        borderStyle: 'dashed',
        marginRight: 12
    },
    addPhotoText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#2563eb',
        marginTop: 8,
        textAlign: 'center'
    },
    nextButton: {
        backgroundColor: '#2563eb',
        flexDirection: 'row',
        padding: 16,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8
    },
    previewScroll: {
        flexDirection: 'row',
        marginBottom: 16
    },
    previewImageSmall: {
        width: 100,
        height: 100,
        borderRadius: 8,
        marginRight: 8
    },
    summaryItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8
    },
    summaryLabel: {
        fontSize: 14,
        color: '#6b7280'
    },
    summaryValue: {
        fontSize: 16,
        fontWeight: '600',
        color: '#111827'
    },
    label: {
        fontSize: 16,
        fontWeight: '600',
        color: '#374151',
        marginBottom: 8,
        marginTop: 16
    },
    notesInput: {
        backgroundColor: '#f9fafb',
        borderRadius: 8,
        padding: 12,
        fontSize: 16,
        borderWidth: 1,
        borderColor: '#d1d5db',
        minHeight: 100
    },
    thumbnail: {
        width: 60,
        height: 60,
        borderRadius: 8,
        marginBottom: 16
    },
    previewImage: {
        width: '100%',
        height: 300,
        borderRadius: 12,
        marginBottom: 16
    },
    iconGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8
    },
    summary: {
        backgroundColor: '#f9fafb',
        padding: 16,
        borderRadius: 8
    },
    summaryText: {
        fontSize: 16,
        color: '#374151',
        marginBottom: 8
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
    },
    nakshaList: {
        maxHeight: 300,
        marginBottom: 16
    },
    nakshaCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        backgroundColor: '#f9fafb',
        borderRadius: 12,
        marginBottom: 8,
        borderWidth: 2,
        borderColor: 'transparent',
        gap: 12
    },
    nakshaCardSelected: {
        borderColor: '#2563eb',
        backgroundColor: '#eff6ff'
    },
    nakshaInfo: {
        flex: 1
    },
    nakshaTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#1f2937'
    },
    nakshaMeta: {
        fontSize: 12,
        color: '#6b7280',
        marginTop: 2
    },
    emptyText: {
        textAlign: 'center',
        padding: 20,
        color: '#9ca3af',
        fontStyle: 'italic'
    },
    skipButton: {
        padding: 12,
        alignItems: 'center'
    },
    skipButtonText: {
        color: '#6b7280',
        fontSize: 14,
        textDecorationLine: 'underline'
    }
});
