-- Authenticated chat messages and media stored directly in Azure SQL.
-- Run against the mansion database before enabling the chat screen.

IF OBJECT_ID(N'dbo.ChatMessages', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ChatMessages (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChatMessages PRIMARY KEY,
    UserId INT NULL,
    Username NVARCHAR(255) NOT NULL,
    MessageText NVARCHAR(4000) NULL,
    ParentMessageId INT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_ChatMessages_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ChatMessages_User FOREIGN KEY (UserId)
      REFERENCES dbo.[User](Id) ON DELETE SET NULL,
    CONSTRAINT FK_ChatMessages_Parent FOREIGN KEY (ParentMessageId)
      REFERENCES dbo.ChatMessages(Id) ON DELETE NO ACTION
  );
END;
GO

IF OBJECT_ID(N'dbo.ChatMessageMedia', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ChatMessageMedia (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChatMessageMedia PRIMARY KEY,
    MessageId INT NOT NULL,
    FileName NVARCHAR(255) NOT NULL,
    MimeType VARCHAR(100) NOT NULL,
    FileSize BIGINT NOT NULL,
    Content VARBINARY(MAX) NOT NULL,
    CONSTRAINT FK_ChatMessageMedia_Message FOREIGN KEY (MessageId)
      REFERENCES dbo.ChatMessages(Id) ON DELETE CASCADE
  );
END;
GO

IF OBJECT_ID(N'dbo.ChatMessageReactions', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ChatMessageReactions (
    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ChatMessageReactions PRIMARY KEY,
    MessageId INT NOT NULL,
    UserId INT NOT NULL,
    Emoji NVARCHAR(16) NOT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_ChatMessageReactions_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_ChatMessageReactions_Message FOREIGN KEY (MessageId)
      REFERENCES dbo.ChatMessages(Id) ON DELETE CASCADE,
    CONSTRAINT FK_ChatMessageReactions_User FOREIGN KEY (UserId)
      REFERENCES dbo.[User](Id) ON DELETE CASCADE,
    CONSTRAINT UQ_ChatMessageReactions_MessageUserEmoji UNIQUE (MessageId, UserId, Emoji)
  );
END;
GO

IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = N'IX_ChatMessages_CreatedAt' AND object_id = OBJECT_ID(N'dbo.ChatMessages')
)
BEGIN
  CREATE INDEX IX_ChatMessages_CreatedAt
    ON dbo.ChatMessages (CreatedAt DESC, Id DESC)
    INCLUDE (UserId, Username);
END;
GO

IF NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = N'IX_ChatMessageMedia_MessageId' AND object_id = OBJECT_ID(N'dbo.ChatMessageMedia')
)
BEGIN
  CREATE INDEX IX_ChatMessageMedia_MessageId
    ON dbo.ChatMessageMedia (MessageId, Id);
END;
GO
