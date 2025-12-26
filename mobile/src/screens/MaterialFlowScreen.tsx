/**
 * Material Flow Screen
 * Icon-based interface for material transactions
 * Issue / Accept / Consume / Waste
 */

import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Alert,
    ActivityIndicator,
    TextInput
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { IconButton } from '../components/IconButton';
import { materialService } from '../services/material-service';
import { sqliteService } from '../database/sqlite-service';
import { authService } from '../services/auth-service';
import { workdayService } from '../services/workday-service';
import { attendanceService } from '../services/attendance-service';
import type { WorkZone, MaterialTransactionType, Task } from '../types/models';

// Mock material list - in production, fetch from server
const MATERIALS = [
    { id: 'cement', name: 'Cement', name_hi: 'सीमेंट', unit: 'bags', icon: 'cube' },
    { id: 'sand', name: 'Sand', name_hi: 'रेत', unit: 'm³', icon: 'layers' },
    { id: 'bricks', name: 'Bricks', name_hi: 'ईंटें', unit: 'pieces', icon: 'square' },
    { id: 'steel', name: 'Steel', name_hi: 'स्टील', unit: 'kg', icon: 'barbell' },
    { id: 'gravel', name: 'Gravel', name_hi: 'बजरी', unit: 'm³', icon: 'diamond' }
];

const QUANTITY_PRESETS = [1, 5, 10, 20, 50, 100];

export const MaterialFlowScreen: React.FC = () => {
    const { t } = useTranslation();
    const [transactionType, setTransactionType] = useState<MaterialTransactionType>('issue');
    const [selectedMaterial, setSelectedMaterial] = useState<string | null>(null);
    const [quantity, setQuantity] = useState<number>(0);
    const [selectedZone, setSelectedZone] = useState<string | null>(null);
    const [selectedTask, setSelectedTask] = useState<string | null>(null);
    const [notes, setNotes] = useState('');
    const [workZones, setWorkZones] = useState<WorkZone[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(false);
    const [step, setStep] = useState<'type' | 'material' | 'quantity' | 'zone' | 'task' | 'confirm'>('type');

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        const zones = await sqliteService.getActiveWorkZones();
        const taskList = await sqliteService.getActiveTasks();
        setWorkZones(zones);
        setTasks(taskList);
    };

    const handleSave = async () => {
        if (!selectedMaterial || quantity <= 0 || !selectedZone) {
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
            const material = MATERIALS.find(m => m.id === selectedMaterial);
            if (!material) throw new Error('Material not found');

            const currentUser = authService.getCurrentUser();
            const role = authService.getRole();

            // Anomaly detection for consumption
            let anomalyFlag = 0;
            if (transactionType === 'consume') {
                const summary = await attendanceService.getTodayAttendanceSummary();
                if (summary.active_workers === 0) {
                    anomalyFlag = 1; // Consumption without active labour
                }
            }

            const result = await materialService.createTransaction(
                {
                    transaction_type: transactionType,
                    material_id: material.id,
                    material_name: material.name,
                    quantity,
                    unit: material.unit,
                    work_zone_id: selectedZone,
                    task_id: selectedTask || undefined,
                    notes: notes,
                    is_late_entry: validation.isLate ? 1 : 0,
                    anomaly_flag: anomalyFlag
                },
                currentUser?.user_id || 'unknown',
                role
            );

            setLoading(false);

            if (result.success) {
                if (anomalyFlag === 1) {
                    Alert.alert('Caution', 'Transaction saved but flagged: No active labor detected for consumption.', [
                        { text: t('common.ok'), onPress: resetForm }
                    ]);
                } else {
                    Alert.alert(t('common.success'), t('material.saved'), [
                        { text: t('common.ok'), onPress: resetForm }
                    ]);
                }
            } else {
                Alert.alert(t('common.error'), result.error || t('errors.save_failed'));
            }
        } catch (error) {
            setLoading(false);
            Alert.alert('Error', 'Failed to save material transaction');
        }
    };

    const resetForm = () => {
        setSelectedMaterial(null);
        setQuantity(0);
        setSelectedZone(null);
        setSelectedTask(null);
        setNotes('');
        setStep('type');
    };

    const getTransactionColor = (type: MaterialTransactionType) => {
        switch (type) {
            case 'issue': return '#3b82f6';
            case 'accept': return '#10b981';
            case 'consume': return '#f59e0b';
            case 'waste': return '#ef4444';
        }
    };

    const getTransactionIcon = (type: MaterialTransactionType) => {
        switch (type) {
            case 'issue': return 'arrow-forward-circle';
            case 'accept': return 'checkmark-circle';
            case 'consume': return 'hammer';
            case 'waste': return 'trash';
        }
    };

    return (
        <View style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <Text style={styles.title}>{t('material.title')}</Text>
                <Ionicons name="cube" size={24} color="#f59e0b" />
            </View>

            <ScrollView style={styles.content}>
                {/* Step 1: Transaction Type */}
                {step === 'type' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Select Transaction Type</Text>
                        <View style={styles.typeGrid}>
                            {(['issue', 'accept', 'consume', 'waste'] as MaterialTransactionType[]).map(type => (
                                <TouchableOpacity
                                    key={type}
                                    style={[
                                        styles.typeCard,
                                        { borderColor: getTransactionColor(type) },
                                        transactionType === type && { backgroundColor: getTransactionColor(type) }
                                    ]}
                                    onPress={() => {
                                        setTransactionType(type);
                                        setStep('material');
                                    }}
                                >
                                    <Ionicons
                                        name={getTransactionIcon(type) as any}
                                        size={48}
                                        color={transactionType === type ? '#ffffff' : getTransactionColor(type)}
                                    />
                                    <Text
                                        style={[
                                            styles.typeText,
                                            transactionType === type && styles.typeTextActive
                                        ]}
                                    >
                                        {t(`material.${type}`)}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                )}

                {/* Step 2: Material Selection */}
                {step === 'material' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('material.select_material')}</Text>
                        <View style={styles.iconGrid}>
                            {MATERIALS.map(material => (
                                <IconButton
                                    key={material.id}
                                    icon={material.icon as any}
                                    label={material.name_hi}
                                    onPress={() => {
                                        setSelectedMaterial(material.id);
                                        setStep('quantity');
                                    }}
                                    selected={selectedMaterial === material.id}
                                    color={getTransactionColor(transactionType)}
                                    size="large"
                                />
                            ))}
                        </View>
                    </View>
                )}

                {/* Step 3: Quantity Input */}
                {step === 'quantity' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('material.enter_quantity')}</Text>

                        {/* Preset Buttons */}
                        <View style={styles.presetGrid}>
                            {QUANTITY_PRESETS.map(preset => (
                                <TouchableOpacity
                                    key={preset}
                                    style={[
                                        styles.presetButton,
                                        quantity === preset && styles.presetButtonActive
                                    ]}
                                    onPress={() => setQuantity(preset)}
                                >
                                    <Text
                                        style={[
                                            styles.presetText,
                                            quantity === preset && styles.presetTextActive
                                        ]}
                                    >
                                        {preset}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        {/* Custom Input */}
                        <View style={styles.customInput}>
                            <Text style={styles.inputLabel}>Custom Quantity:</Text>
                            <TextInput
                                style={styles.input}
                                value={quantity > 0 ? quantity.toString() : ''}
                                onChangeText={(text) => {
                                    const num = parseInt(text) || 0;
                                    setQuantity(num);
                                }}
                                keyboardType="numeric"
                                placeholder="Enter quantity"
                            />
                            <Text style={styles.unit}>
                                {MATERIALS.find(m => m.id === selectedMaterial)?.unit}
                            </Text>
                        </View>

                        {/* Continue Button */}
                        <TouchableOpacity
                            style={[
                                styles.continueButton,
                                quantity <= 0 && styles.buttonDisabled
                            ]}
                            onPress={() => setStep('zone')}
                            disabled={quantity <= 0}
                        >
                            <Text style={styles.buttonText}>{t('common.next')}</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* Step 4: Work Zone */}
                {step === 'zone' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('material.select_zone')}</Text>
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

                {/* Step 5: Task (Optional) */}
                {step === 'task' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>Link to Task (Optional)</Text>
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
                        <TouchableOpacity
                            style={styles.skipButton}
                            onPress={() => {
                                setSelectedTask(null);
                                setStep('confirm');
                            }}
                        >
                            <Text style={styles.skipButtonText}>Skip Task Linking</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* Step 5: Confirm */}
                {step === 'confirm' && (
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>{t('common.confirm')}</Text>
                        <View style={styles.summary}>
                            <View style={styles.summaryRow}>
                                <Ionicons
                                    name={getTransactionIcon(transactionType) as any}
                                    size={32}
                                    color={getTransactionColor(transactionType)}
                                />
                                <Text style={styles.summaryTitle}>
                                    {t(`material.${transactionType}`)}
                                </Text>
                            </View>

                            <View style={styles.summaryItem}>
                                <Text style={styles.summaryLabel}>Material:</Text>
                                <Text style={styles.summaryValue}>
                                    {MATERIALS.find(m => m.id === selectedMaterial)?.name_hi}
                                </Text>
                            </View>

                            <View style={styles.summaryItem}>
                                <Text style={styles.summaryLabel}>Quantity:</Text>
                                <Text style={styles.summaryValue}>
                                    {quantity} {MATERIALS.find(m => m.id === selectedMaterial)?.unit}
                                </Text>
                            </View>

                            <View style={styles.summaryItem}>
                                <Text style={styles.summaryLabel}>Zone:</Text>
                                <Text style={styles.summaryValue}>
                                    {workZones.find(z => z.id === selectedZone)?.name_hi}
                                </Text>
                            </View>

                            {selectedTask && (
                                <View style={styles.summaryItem}>
                                    <Text style={styles.summaryLabel}>Task:</Text>
                                    <Text style={styles.summaryValue}>
                                        {tasks.find(t => t.id === selectedTask)?.name_hi}
                                    </Text>
                                </View>
                            )}

                            <View style={styles.noteInput}>
                                <Ionicons name="create" size={18} color="#6b7280" />
                                <TextInput
                                    style={styles.notes}
                                    placeholder="Add notes / remarks..."
                                    value={notes}
                                    onChangeText={setNotes}
                                    multiline
                                />
                            </View>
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
                            const steps = ['type', 'material', 'quantity', 'zone', 'task', 'confirm'];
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
    typeGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12
    },
    typeCard: {
        flex: 1,
        minWidth: '45%',
        backgroundColor: '#f9fafb',
        borderRadius: 12,
        padding: 20,
        alignItems: 'center',
        borderWidth: 2
    },
    typeText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#374151',
        marginTop: 8
    },
    typeTextActive: {
        color: '#ffffff'
    },
    iconGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8
    },
    presetGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 24
    },
    presetButton: {
        backgroundColor: '#f3f4f6',
        paddingHorizontal: 24,
        paddingVertical: 16,
        borderRadius: 8,
        borderWidth: 2,
        borderColor: 'transparent'
    },
    presetButtonActive: {
        backgroundColor: '#2563eb',
        borderColor: '#2563eb'
    },
    presetText: {
        fontSize: 18,
        fontWeight: '600',
        color: '#374151'
    },
    presetTextActive: {
        color: '#ffffff'
    },
    customInput: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 24
    },
    inputLabel: {
        fontSize: 16,
        color: '#374151',
        fontWeight: '600'
    },
    input: {
        flex: 1,
        backgroundColor: '#f9fafb',
        borderRadius: 8,
        padding: 12,
        fontSize: 18,
        borderWidth: 1,
        borderColor: '#d1d5db'
    },
    unit: {
        fontSize: 16,
        color: '#6b7280',
        fontWeight: '600'
    },
    continueButton: {
        backgroundColor: '#2563eb',
        padding: 16,
        borderRadius: 8,
        alignItems: 'center'
    },
    summary: {
        backgroundColor: '#f9fafb',
        padding: 16,
        borderRadius: 8
    },
    summaryRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 16,
        paddingBottom: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb'
    },
    summaryTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#111827'
    },
    summaryItem: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 12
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
    skipButton: {
        marginTop: 20,
        padding: 12,
        alignItems: 'center'
    },
    skipButtonText: {
        color: '#6b7280',
        fontSize: 14,
        textDecorationLine: 'underline'
    },
    noteInput: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: '#ffffff',
        borderRadius: 8,
        padding: 12,
        marginTop: 16,
        borderWidth: 1,
        borderColor: '#e5e7eb',
        gap: 8
    },
    notes: {
        flex: 1,
        minHeight: 60,
        textAlignVertical: 'top',
        fontSize: 14,
        color: '#374151'
    }
});
