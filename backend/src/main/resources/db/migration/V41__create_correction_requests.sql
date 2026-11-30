-- V19 was independently used for this table and refresh_token on different branches.
-- Existing deployments may already have correction_request from their earlier V19.
CREATE TABLE IF NOT EXISTS correction_request (
    correction_request_id BIGINT NOT NULL AUTO_INCREMENT,
    place_id BIGINT NOT NULL,
    requester_id BIGINT NULL,
    processor_id BIGINT NULL,
    reason TEXT NOT NULL,
    process_status VARCHAR(20) NOT NULL,
    process_result_memo TEXT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (correction_request_id),
    INDEX idx_correction_request_requester (requester_id, correction_request_id),
    CONSTRAINT fk_correction_request_place FOREIGN KEY (place_id) REFERENCES place (place_id) ON DELETE CASCADE,
    CONSTRAINT fk_correction_request_requester FOREIGN KEY (requester_id) REFERENCES `user` (user_id) ON DELETE SET NULL,
    CONSTRAINT fk_correction_request_processor FOREIGN KEY (processor_id) REFERENCES `user` (user_id) ON DELETE SET NULL
);
