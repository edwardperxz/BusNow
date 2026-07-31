import React from 'react';
import { View, TouchableOpacity, Text, Platform } from 'react-native';
import { BusNowColors, CommonStyles } from '../../styles/colors';

interface HamburgerButtonProps {
  onPress: () => void;
  isOpen: boolean;
}

const HamburgerButton: React.FC<HamburgerButtonProps> = ({ onPress, isOpen }) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        position: 'absolute',
        top: Platform.OS === 'ios' ? 54 : 44,
        left: 16,
        width: 46,
        height: 46,
        borderRadius: 23,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: 'rgba(15, 83, 164, 0.16)',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
        elevation: 6,
      }}
    >
      <View style={{
        width: 18,
        height: 14,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <View style={{
          width: 18,
          height: 2.2,
          backgroundColor: BusNowColors.primary,
          borderRadius: 1.1,
        }} />
        <View style={{
          width: 18,
          height: 2.2,
          backgroundColor: BusNowColors.primary,
          borderRadius: 1.1,
        }} />
        <View style={{
          width: 18,
          height: 2.2,
          backgroundColor: BusNowColors.primary,
          borderRadius: 1.1,
        }} />
      </View>
    </TouchableOpacity>
  );
};

export default HamburgerButton;