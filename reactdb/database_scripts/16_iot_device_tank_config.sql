-- Store per-device tank geometry and display metadata for IoT monitoring.

IF OBJECT_ID(N'dbo.IotDeviceTankConfig', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.IotDeviceTankConfig (
    DeviceId NVARCHAR(100) NOT NULL CONSTRAINT PK_IotDeviceTankConfig PRIMARY KEY,
    DisplayName NVARCHAR(100) NOT NULL,
    TankShape VARCHAR(20) NOT NULL,
    LengthCm DECIMAL(10, 2) NULL,
    WidthCm DECIMAL(10, 2) NULL,
    HeightCm DECIMAL(10, 2) NOT NULL,
    DiameterCm DECIMAL(10, 2) NULL,
    SensorHeightCm DECIMAL(10, 2) NULL,
    CapacityLitres DECIMAL(12, 2) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_IotDeviceTankConfig_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_IotDeviceTankConfig_UpdatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_IotDeviceTankConfig_TankShape CHECK (TankShape IN ('rectangular', 'cylindrical')),
    CONSTRAINT CK_IotDeviceTankConfig_Height CHECK (HeightCm > 0),
    CONSTRAINT CK_IotDeviceTankConfig_RectangularDimensions CHECK (
      TankShape <> 'rectangular'
      OR (LengthCm IS NOT NULL AND LengthCm > 0 AND WidthCm IS NOT NULL AND WidthCm > 0)
    ),
    CONSTRAINT CK_IotDeviceTankConfig_CylindricalDimensions CHECK (
      TankShape <> 'cylindrical' OR (DiameterCm IS NOT NULL AND DiameterCm > 0)
    ),
    CONSTRAINT CK_IotDeviceTankConfig_OptionalDimensions CHECK (
      (LengthCm IS NULL OR LengthCm > 0)
      AND (WidthCm IS NULL OR WidthCm > 0)
      AND (DiameterCm IS NULL OR DiameterCm > 0)
      AND (SensorHeightCm IS NULL OR SensorHeightCm > 0)
      AND (CapacityLitres IS NULL OR CapacityLitres > 0)
    )
  );
END;
GO
