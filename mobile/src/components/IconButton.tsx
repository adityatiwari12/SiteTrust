/**
 * IconButton Component
 * Large, accessible button with icon and optional label
 * Designed for low-literacy users
 */

import React from 'react';
import { TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface IconButtonProps {
    icon: keyof typeof Ionicons.glyphMap;
    label?: string;
    onPress: () => void;
    color?: string;
    size?: 'small' | 'medium' | 'large';
    disabled?: boolean;
    selected?: boolean;
}

export const IconButton: React.FC<IconButtonProps> = ({
    icon,
    label,
    onPress,
    color = '#2563eb',
    size = 'medium',
    disabled = false,
    selected = false
}) => {
    const sizeConfig = {
        small: { button: 60, icon: 24, text: 12 },
        medium: { button: 80, icon: 32, text: 14 },
        large: { button: 100, icon: 40, text: 16 }
    };

    const config = sizeConfig[size];

    return (
        <TouchableOpacity
            style={[
                styles.container,
                {
                    width: config.button,
                    height: config.button,
                    backgroundColor: selected ? color : '#f3f4f6',
                    opacity: disabled ? 0.5 : 1
                }
            ]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.7}
        >
            <Ionicons
                name={icon}
                size={config.icon}
                color={selected ? '#ffffff' : color}
            />
            {label && (
                <Text
                    style={[
                        styles.label,
                        {
                            fontSize: config.text,
                            color: selected ? '#ffffff' : '#374151'
                        }
                    ]}
                    numberOfLines={2}
                >
                    {label}
                </Text>
            )}
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    container: {
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 8,
        margin: 4,
        elevation: 2,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4
    },
    label: {
        marginTop: 4,
        textAlign: 'center',
        fontWeight: '600'
    }
});
