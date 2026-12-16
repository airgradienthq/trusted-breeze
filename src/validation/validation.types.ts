export type MeasurementIdentifier = {
  locationId: number;
  measuredAt: Date;
};

export type PendingMeasurement = MeasurementIdentifier & {
  pm25: number | null;
};

export type ValidationResult = MeasurementIdentifier & {
  status: 'COMPLETED' | 'FAILED';
  isPm25Outlier: boolean;
};
