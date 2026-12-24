USE [mansion];
GO

IF COL_LENGTH(N'dbo.RoomCleaningStatus', N'ImmediateCleaning') IS NULL
BEGIN
  ALTER TABLE [dbo].[RoomCleaningStatus]
    ADD [ImmediateCleaning] [bit] NOT NULL
    CONSTRAINT [DF_RoomCleaningStatus_ImmediateCleaning] DEFAULT (0);
END;
GO
