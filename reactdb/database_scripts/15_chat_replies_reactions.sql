-- Add message replies and emoji reactions to the authenticated team chat.
-- Run against the mansion database after 14_chat_media.sql.

IF COL_LENGTH(N'dbo.ChatMessages', N'ParentMessageId') IS NULL
BEGIN
  ALTER TABLE dbo.ChatMessages ADD ParentMessageId INT NULL;
END;
GO

IF NOT EXISTS (
  SELECT 1 FROM sys.foreign_keys
  WHERE name = N'FK_ChatMessages_Parent'
    AND parent_object_id = OBJECT_ID(N'dbo.ChatMessages')
)
BEGIN
  ALTER TABLE dbo.ChatMessages
    ADD CONSTRAINT FK_ChatMessages_Parent
    FOREIGN KEY (ParentMessageId) REFERENCES dbo.ChatMessages(Id) ON DELETE NO ACTION;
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
