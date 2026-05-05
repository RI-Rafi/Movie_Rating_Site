USE mediahive;

INSERT INTO User (user_id, FName, LName, email, password_hash, status)
VALUES (
    '0bfc6bbf-2766-590b-b18f-10e9bb6d65bb',
    'Admin',
    'User',
    'admin@mail.com',
    '$2b$12$7Rm2Rgj6t2Gb.LfGaJ.nd.suoZYURD26VZXRZoARDoy58A.Y9ivam',
    'active'
)
ON DUPLICATE KEY UPDATE
    FName = VALUES(FName),
    LName = VALUES(LName),
    password_hash = VALUES(password_hash),
    status = 'active';
