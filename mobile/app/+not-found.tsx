import React from 'react';
import { Redirect } from 'expo-router';

// Any unmatched deep-link/path should fall back to app entry.
export default function NotFoundScreen() {
  return <Redirect href="/" />;
}

