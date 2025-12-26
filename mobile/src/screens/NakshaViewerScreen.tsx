/**
 * Naksha Viewer Screen
 * View and download architecture drawings for offline access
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
    Dimensions,
    Linking
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
// import Pdf from 'react-native-pdf'; // Not supported in Expo Go
import { nakshaService } from '../services/naksha-service';
import type { NakshaFile } from '../types/models';

export const NakshaViewerScreen: React.FC = () => {
    const { t } = useTranslation();
    const [nakshaFiles, setNakshaFiles] = useState<NakshaFile[]>([]);
    const [selectedFile, setSelectedFile] = useState<NakshaFile | null>(null);
    const [downloading, setDownloading] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadNakshaFiles();
    }, []);

    const loadNakshaFiles = async () => {
        setLoading(true);
        const files = await nakshaService.getNakshaFiles();
        setNakshaFiles(files);
        setLoading(false);
    };

    const handleDownload = async (fileId: string) => {
        setDownloading(fileId);
        const result = await nakshaService.downloadNaksha(fileId);
        setDownloading(null);

        if (result.success) {
            Alert.alert(t('common.success'), 'File downloaded for offline viewing');
            loadNakshaFiles(); // Refresh list
        } else {
            Alert.alert(t('common.error'), result.error || 'Download failed');
        }
    };

    const handleView = async (file: NakshaFile) => {
        // Check if available offline
        const isOffline = await nakshaService.isAvailableOffline(file.id);

        if (!isOffline && !file.local_path) {
            Alert.alert(
                'Download Required',
                'This file needs to be downloaded for viewing',
                [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Download', onPress: () => handleDownload(file.id) }
                ]
            );
            return;
        }

        setSelectedFile(file);
    };

    const handleDelete = async (fileId: string) => {
        Alert.alert(
            t('common.confirm'),
            'Delete cached file?',
            [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('common.delete'),
                    style: 'destructive',
                    onPress: async () => {
                        const result = await nakshaService.deleteCachedNaksha(fileId);
                        if (result.success) {
                            loadNakshaFiles();
                        }
                    }
                }
            ]
        );
    };

    if (loading) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#2563eb" />
            </View>
        );
    }

    if (selectedFile && selectedFile.local_path) {
        return (
            <View style={styles.container}>
                {/* Header */}
                <View style={styles.viewerHeader}>
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => setSelectedFile(null)}
                    >
                        <Ionicons name="arrow-back" size={24} color="#ffffff" />
                    </TouchableOpacity>
                    <Text style={styles.viewerTitle} numberOfLines={1}>
                        {selectedFile.title}
                    </Text>
                </View>

                {/* PDF Viewer Placeholder for Expo Go */}
                {selectedFile.file_type === 'pdf' ? (
                    <View style={styles.centerContainer}>
                        <Ionicons name="document-text" size={64} color="#2563eb" />
                        <Text style={{ marginTop: 16, marginBottom: 16, fontSize: 16 }}>PDF Viewer not available in Expo Go</Text>
                        <TouchableOpacity
                            style={styles.downloadButton}
                            onPress={() => Linking.openURL(selectedFile.local_path || '')}
                        >
                            <Text style={styles.downloadText}>Open in External App</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={styles.centerContainer}>
                        <Text>Image viewer not implemented</Text>
                    </View>
                )}
            </View>
        );
    }

    return (
        <View style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
                <Text style={styles.title}>{t('naksha.title')}</Text>
            </View>

            {/* File List */}
            <ScrollView style={styles.content}>
                {nakshaFiles.length === 0 ? (
                    <View style={styles.emptyState}>
                        <Ionicons name="document-text-outline" size={64} color="#9ca3af" />
                        <Text style={styles.emptyText}>No drawings available</Text>
                    </View>
                ) : (
                    nakshaFiles.map(file => (
                        <View key={file.id} style={styles.fileCard}>
                            <View style={styles.fileIcon}>
                                <Ionicons
                                    name={file.file_type === 'pdf' ? 'document-text' : 'image'}
                                    size={32}
                                    color="#2563eb"
                                />
                            </View>

                            <View style={styles.fileInfo}>
                                <Text style={styles.fileName}>{file.title}</Text>
                                <Text style={styles.fileSize}>
                                    {file.file_size ? `${(file.file_size / 1024 / 1024).toFixed(2)} MB` : 'Unknown size'}
                                </Text>
                                {file.downloaded === 1 && (
                                    <View style={styles.offlineBadge}>
                                        <Ionicons name="checkmark-circle" size={16} color="#10b981" />
                                        <Text style={styles.offlineText}>{t('naksha.downloaded')}</Text>
                                    </View>
                                )}
                            </View>

                            <View style={styles.fileActions}>
                                {file.downloaded === 1 ? (
                                    <>
                                        <TouchableOpacity
                                            style={styles.actionButton}
                                            onPress={() => handleView(file)}
                                        >
                                            <Ionicons name="eye" size={24} color="#2563eb" />
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={styles.actionButton}
                                            onPress={() => handleDelete(file.id)}
                                        >
                                            <Ionicons name="trash" size={24} color="#ef4444" />
                                        </TouchableOpacity>
                                    </>
                                ) : (
                                    <TouchableOpacity
                                        style={[
                                            styles.downloadButton,
                                            downloading === file.id && styles.buttonDisabled
                                        ]}
                                        onPress={() => handleDownload(file.id)}
                                        disabled={downloading === file.id}
                                    >
                                        {downloading === file.id ? (
                                            <ActivityIndicator size="small" color="#ffffff" />
                                        ) : (
                                            <>
                                                <Ionicons name="download" size={20} color="#ffffff" />
                                                <Text style={styles.downloadText}>{t('naksha.download')}</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    ))
                )}
            </ScrollView>
        </View>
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
    header: {
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb'
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        color: '#111827'
    },
    content: {
        flex: 1
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        padding: 48
    },
    emptyText: {
        fontSize: 16,
        color: '#6b7280',
        marginTop: 16
    },
    fileCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb'
    },
    fileIcon: {
        width: 48,
        height: 48,
        borderRadius: 8,
        backgroundColor: '#eff6ff',
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12
    },
    fileInfo: {
        flex: 1
    },
    fileName: {
        fontSize: 16,
        fontWeight: '600',
        color: '#111827',
        marginBottom: 4
    },
    fileSize: {
        fontSize: 14,
        color: '#6b7280',
        marginBottom: 4
    },
    offlineBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4
    },
    offlineText: {
        fontSize: 12,
        color: '#10b981',
        fontWeight: '600'
    },
    fileActions: {
        flexDirection: 'row',
        gap: 8
    },
    actionButton: {
        width: 44,
        height: 44,
        borderRadius: 8,
        backgroundColor: '#f3f4f6',
        justifyContent: 'center',
        alignItems: 'center'
    },
    downloadButton: {
        flexDirection: 'row',
        backgroundColor: '#2563eb',
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 8,
        alignItems: 'center',
        gap: 6
    },
    downloadText: {
        color: '#ffffff',
        fontSize: 14,
        fontWeight: '600'
    },
    buttonDisabled: {
        opacity: 0.5
    },
    viewerHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#2563eb',
        padding: 16,
        gap: 12
    },
    backButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.2)',
        justifyContent: 'center',
        alignItems: 'center'
    },
    viewerTitle: {
        flex: 1,
        fontSize: 18,
        fontWeight: '600',
        color: '#ffffff'
    },
    pdf: {
        flex: 1,
        width: Dimensions.get('window').width,
        backgroundColor: '#f3f4f6'
    }
});
