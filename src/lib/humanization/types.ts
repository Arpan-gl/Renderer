/**
 * Humanization Types and Configuration
 */

import { WRITING_PERSONAS } from './writing-styles';

/**
 * Humanization config that can be passed to generation functions
 */
export interface HumanizationConfig {
  enabled: boolean;
  intensity: 'maximum'; // Only maximum supported - no other options
  persona?: typeof WRITING_PERSONAS[0];
  seed?: number;
}

export const DEFAULT_HUMANIZATION_CONFIG: HumanizationConfig = {
  enabled: true,
  intensity: 'maximum',
};
