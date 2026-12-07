import { v7 as uuidv7 } from "uuid";

/**
 * Generates a monotonically ordered RFC 9562 UUIDv7 string.
 */
export function generateUuidV7(): string {
	return uuidv7();
}
