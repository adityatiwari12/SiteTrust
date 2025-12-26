/**
 * Offline Detection Utility
 * Monitors network state and provides offline mode handling
 */

import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import { useState, useEffect } from 'react';

class OfflineDetector {
    private isOnline: boolean = false;
    private listeners: ((isOnline: boolean) => void)[] = [];

    constructor() {
        this.init();
    }

    private init() {
        NetInfo.addEventListener((state: NetInfoState) => {
            const wasOnline = this.isOnline;
            this.isOnline = state.isConnected === true && state.isInternetReachable === true;

            // Notify listeners if state changed
            if (wasOnline !== this.isOnline) {
                this.notifyListeners();
            }
        });
    }

    /**
     * Get current online status
     */
    getIsOnline(): boolean {
        return this.isOnline;
    }

    /**
     * Subscribe to network state changes
     */
    subscribe(callback: (isOnline: boolean) => void): () => void {
        this.listeners.push(callback);

        // Return unsubscribe function
        return () => {
            this.listeners = this.listeners.filter(cb => cb !== callback);
        };
    }

    private notifyListeners() {
        this.listeners.forEach(callback => callback(this.isOnline));
    }

    /**
     * Check if network is available
     */
    async checkConnection(): Promise<boolean> {
        const state = await NetInfo.fetch();
        return state.isConnected === true && state.isInternetReachable === true;
    }
}

export const offlineDetector = new OfflineDetector();

/**
 * React hook for network status
 */
export function useNetworkStatus() {
    const [isOnline, setIsOnline] = useState(offlineDetector.getIsOnline());

    useEffect(() => {
        const unsubscribe = offlineDetector.subscribe(setIsOnline);
        return unsubscribe;
    }, []);

    return isOnline;
}
