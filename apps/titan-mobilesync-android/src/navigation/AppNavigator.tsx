/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { JobQueueScreen } from '../../../titan-mobilesync-ios/src/core/screens/JobQueueScreen.js';
import { JobDetailScreen } from '../../../titan-mobilesync-ios/src/core/screens/JobDetailScreen.js';
import { DeviceStatusScreen } from '../../../titan-mobilesync-ios/src/core/screens/DeviceStatusScreen.js';
import { ProductionReportScreen } from '../../../titan-mobilesync-ios/src/core/screens/ProductionReportScreen.js';

type JobStackParamList = {
  JobQueue: undefined;
  JobDetail: { jobId: string };
};

type DeviceStackParamList = {
  Devices: undefined;
};

type ReportStackParamList = {
  Reports: undefined;
};

type MainTabParamList = {
  JobQueueTab: undefined;
  DevicesTab: undefined;
  ReportsTab: undefined;
};

const JobStack = createStackNavigator<JobStackParamList>();
const DeviceStack = createStackNavigator<DeviceStackParamList>();
const ReportStack = createStackNavigator<ReportStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function JobQueueStack() {
  return (
    <JobStack.Navigator>
      <JobStack.Screen name="JobQueue" component={JobQueueScreen} options={{ title: 'Job Queue' }} />
      <JobStack.Screen name="JobDetail" component={JobDetailScreen} options={{ title: 'Job Detail' }} />
    </JobStack.Navigator>
  );
}

function DeviceStackScreen() {
  return (
    <DeviceStack.Navigator>
      <DeviceStack.Screen name="Devices" component={DeviceStatusScreen} options={{ title: 'Devices' }} />
    </DeviceStack.Navigator>
  );
}

function ReportStackScreen() {
  return (
    <ReportStack.Navigator>
      <ReportStack.Screen name="Reports" component={ProductionReportScreen} options={{ title: 'Production Report' }} />
    </ReportStack.Navigator>
  );
}

export function AppNavigator() {
  return (
    <NavigationContainer>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen
          name="JobQueueTab"
          component={JobQueueStack}
          options={{ title: 'Job Queue', tabBarLabel: 'Jobs' }}
        />
        <Tab.Screen
          name="DevicesTab"
          component={DeviceStackScreen}
          options={{ title: 'Devices', tabBarLabel: 'Devices' }}
        />
        <Tab.Screen
          name="ReportsTab"
          component={ReportStackScreen}
          options={{ title: 'Reports', tabBarLabel: 'Reports' }}
        />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
