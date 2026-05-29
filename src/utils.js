import * as THREE from 'three';

const STORAGE_KEY = 'ar_memory_palace_data';

export function saveMemoryPalace(memoryAnchors) {
    const dataToSave = memoryAnchors.map(anchor => {
        const matrixArray = anchor.matrixAutoUpdate ? anchor.matrix.toArray() : anchor.matrixWorld.toArray();
        return {
            text: anchor.userData.originalText,
            image: anchor.userData.imageBase64,
            matrix: matrixArray
        };
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
    console.log(`[Storage] Saved ${dataToSave.length} items to local storage.`);
}

export function loadMemoryPalaceData() {
    const savedData = localStorage.getItem(STORAGE_KEY);
    if (savedData) {
        try {
            const parsedData = JSON.parse(savedData);
            console.log(`[Storage] Loaded ${parsedData.length} items from local storage.`);
            return parsedData;
        } catch (e) {
            console.error("[Storage] Failed to parse saved memory palace data", e);
        }
    }
    return [];
}

export function getLevenshteinDistance(a, b) {
    const matrix = [];
    for (let i = 0; i <= b.length; i++) matrix[i] = [i];
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b.charAt(i - 1) === a.charAt(j - 1)) {
                matrix[i][j] = matrix[i - 1][j - 1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i - 1][j - 1] + 1, 
                    Math.min(matrix[i][j - 1] + 1, 
                             matrix[i - 1][j] + 1) 
                );
            }
        }
    }
    return matrix[b.length][a.length];
}

export function isFuzzyMatch(spokenText, targetText) {
    const spokenWords = spokenText.split(/\s+/);
    const targetWords = targetText.split(/\s+/);

    return targetWords.every(tWord => {
        const maxDistance = tWord.length > 5 ? 2 : 1;
        return spokenWords.some(sWord => {
            if (sWord.includes(tWord) || tWord.includes(sWord)) return true;
            return getLevenshteinDistance(tWord, sWord) <= maxDistance;
        });
    });
}