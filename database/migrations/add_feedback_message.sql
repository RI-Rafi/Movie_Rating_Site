USE mediahive;

CREATE TABLE IF NOT EXISTS Feedback_Message (
    feedback_id   CHAR(36)     NOT NULL DEFAULT (UUID()),
    user_id       CHAR(36)     NOT NULL,
    subject       VARCHAR(255) NOT NULL,
    body          TEXT         NOT NULL,
    admin_reply   TEXT         DEFAULT NULL,
    status        VARCHAR(50)  NOT NULL DEFAULT 'open'
        COMMENT 'open, replied',
    is_reply_read BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    replied_at    TIMESTAMP    NULL DEFAULT NULL,

    CONSTRAINT pk_feedback_message       PRIMARY KEY (feedback_id),
    CONSTRAINT fk_feedback_message_user  FOREIGN KEY (user_id)
        REFERENCES User (user_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE INDEX idx_feedback_message_user ON Feedback_Message (user_id);
CREATE INDEX idx_feedback_message_status ON Feedback_Message (status);
