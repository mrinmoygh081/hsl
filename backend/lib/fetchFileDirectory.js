/* eslint-disable no-undef */
const path = require('path');
const fs = require('fs');
const Message = require('../utils/messages');

const directoryPoPath = path.join(__dirname, "..", "uploads", "po")
const POfileFilter = async (id) => {
	try {

		const files = await fs.promises.readdir(directoryPoPath); // Use promise-based readdir for async handling

		// Filter files by unique IDs
		const uniqueIds = [...new Set(files.map(file => parseInt(file.split('_')[0])))];

		const filterId = uniqueIds.filter((u_id) => u_id == id);

		if (filterId.length === 0) {
			throw new Error(`No files found for ID ${id}`);
		}

		// Find the most recent file for each unique ID
		const filteredFiles = filterId.map(id => {
			const filteredFilesById = files.filter(file => parseInt(file.split('_')[0]) === id);

			if (filteredFilesById.length === 0) {
				throw new Error(`No files found for ID By filter ${id}`)
			}

			const incrementNumbers = filteredFilesById.map(file => parseInt(file.split('_')[1] + file.split('_')[2]));
			const mostRecentIndex = incrementNumbers.indexOf(Math.max(...incrementNumbers));

			return filteredFilesById[mostRecentIndex];
		});

		return { success: true, msg: Message.FILE_FETCH_SUCCESSFULLY, data: filteredFiles }; // Return the array of most recent files

	} catch (err) {
		return { success: false, msg: err.message, data: null }; // Return an empty array on error
	}
};

const POfileFilterOrderBy = async (id) => {
	try {
		const files = await fs.promises.readdir(directoryPoPath); // Use promise-based readdir for async handling
		// Filter files by unique IDs
		const uniqueIds = [...new Set(files.map(file => parseInt(file.split('_')[0])))];

		const filterId = uniqueIds.filter((u_id) => u_id == id);

		if (filterId.length === 0) {
			throw new Error(`No files found for ID ${id}`);
		}

		// Find the most recent file for each unique ID
		const filteredFiles = filterId.map(id => {
			const filteredFilesById = files.filter(file => parseInt(file.split('_')[0]) === id);

			if (filteredFilesById.length === 0) {
				throw new Error(`No files found for ID By filter ${id}`)
			}
			return filteredFilesById;
		});
		const sortedFiles = filteredFiles[0].sort(customSort);

		sortedFiles.shift();
		return { success: true, msg: "file fetched", data: sortedFiles }; // Return the array of most recent files

	} catch (err) {
		return { success: false, msg: err.message, data: null }; // Return an empty array on error
	}
};

function customSort(a, b) {
	var dateA = a.split("_")[1] // Extracts YYYYMMDD from filename
	var timeA = a.split("_")[2].split(".")[0]; // Extracts HHMMSS from filename
	var dateB = b.split("_")[1];
	var timeB = b.split("_")[2].split(".")[0]

	// Concatenate date and time strings for comparison
	var dateTimeA = parseInt(dateA + timeA);
	var dateTimeB = parseInt(dateB + timeB);

	// Compare the concatenated strings
	if (dateTimeA > dateTimeB) return -1;
	if (dateTimeA < dateTimeB) return 1;
	return 0; // If equal
}

// eslint-disable-next-line no-unused-vars
const paymentAdviceFiles = async (id) => {
	try {
		const pymtDirPath = path.join(__dirname, "..", "uploads", "paymentadvice");

		const files = await fs.promises.readdir(pymtDirPath); // Use promise-based readdir for async handling

		return { success: true, msg: "file fetched", data: files }; // Return the array of most recent files

	} catch (err) {
		return { success: false, msg: err.message, data: null }; // Return an empty array on error
	}
};


const POfileFilterDoc = async (id) => {
  try {
    const files = await fs.promises.readdir(directoryPoPath);

    // Convert input ID to string
    const searchId = String(id);

    // Filter files matching the PO ID
    const filteredFiles = files.filter((file) => {
      const fileName = path.parse(file).name;
      const parts = fileName.split("_");

      return parts[0] === searchId;
    });

    if (filteredFiles.length === 0) {
      throw new Error(`No files found for ID ${id}`);
    }

    // Sort files by increment numbers (descending)
    filteredFiles.sort((a, b) => {
      const partsA = path.parse(a).name.split("_");
      const partsB = path.parse(b).name.split("_");

      const incrementA = parseInt(partsA[1], 10) || 0;
      const incrementB = parseInt(partsB[1], 10) || 0;

      const versionA = parseInt(partsA[2], 10) || 0;
      const versionB = parseInt(partsB[2], 10) || 0;

      return incrementB - incrementA || versionB - versionA;
    });

    // Get the latest file
    const latestFile = filteredFiles[0];

    console.log("PO ID:", id);
    console.log("Matched files:", filteredFiles);
    console.log("Latest file:", latestFile);

    return {
      success: true,
      msg: Message.FILE_FETCH_SUCCESSFULLY,
      data: [latestFile],
    };
  } catch (err) {
    console.error("POfileFilter Error:", err);

    return {
      success: false,
      msg: err.message,
      data: null,
    };
  }
};
module.exports = {
  POfileFilter,
  POfileFilterDoc,
  POfileFilterOrderBy,
  paymentAdviceFiles,
};
